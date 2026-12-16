<?php
// Customer page analytics (owner dashboard → Analytics). The customer page calls `visit` once per
// visitor per day ("visit"), and once when they first add something to the cart ("cart"). The server
// adds the visitor's approximate city, looked up from their internet address with ip-api.com (the
// owner's choice, Dec 16 2026), and saves only the city: never the address itself. The lookup is
// remembered for 30 days per address (by a hash of it), so the outside service is asked rarely.
declare(strict_types=1);

final class Visits {
  public static function record(PDO $db, Rules $rules, array $cfg, stdClass $in, string $ip): bool {
    $kind = (string)($in->kind ?? '');
    if (!in_array($kind, ['visit', 'cart'], true)) throw new ApiError('invalid-argument', 'Bad kind');
    $vid = (string)($in->vid ?? '');
    if (!preg_match('/^[A-Za-z0-9]{8,40}$/', $vid)) throw new ApiError('invalid-argument', 'Bad visitor');
    $clip = fn($v, $n) => mb_substr(preg_replace('/[^\p{L}\p{N} .,:\/_\-]/u', '', (string)$v), 0, $n);
    $src = $clip($in->src ?? '', 40) ?: 'Direct';
    $dev = in_array($in->dev ?? '', ['phone', 'tablet', 'computer', 'app'], true) ? $in->dev : 'phone';

    // at most 30 calls an hour from one address (a page can't flood the counts)
    $key = 'visit:' . hash('sha256', $ip);
    $now = Store::now();
    $q = $db->prepare('SELECT n, until FROM hits WHERE k = ?'); $q->execute([$key]); $r = $q->fetch(PDO::FETCH_ASSOC);
    if ($r && (int)$r['until'] > $now) {
      if ((int)$r['n'] >= 30) return false;
      $db->prepare('UPDATE hits SET n = n + 1 WHERE k = ?')->execute([$key]);
    } else $db->prepare(Store::isPg($db)
        ? 'INSERT INTO hits (k, n, until) VALUES (?, 1, ?) ON CONFLICT (k) DO UPDATE SET n = 1, until = EXCLUDED.until'
        : 'REPLACE INTO hits (k, n, until) VALUES (?, 1, ?)')->execute([$key, $now + 3600_000]);

    $store = new Store($db, $rules, null, true); // the server's own save (visits can't be written from a page)
    $place = $kind === 'visit' ? self::place($store, $ip, $cfg) : null;
    $data = (object)['kind' => $kind, 'vid' => $vid, 'src' => $src, 'dev' => $dev, 'at' => (object)['__st' => 1]];
    if ($place) { $data->city = $place['city']; $data->region = $place['region']; $data->country = $place['country']; }
    $store->commit([(object)['op' => 'set', 'path' => 'visits/' . bin2hex(random_bytes(10)), 'data' => $data]]);
    return true;
  }

  // The city of an internet address, remembered 30 days (by its hash). null when unknown.
  private static function place(Store $store, string $ip, array $cfg): ?array {
    if ($ip === '' || !filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE)) return null;
    $path = 'ipcity/' . substr(hash('sha256', 'lugaw:' . $ip), 0, 40);
    $c = $store->get($path);
    if ($c['exists'] && ((int)($c['data']->at->__t ?? 0)) > Store::now() - 30 * 86400_000)
      return $c['data']->city === '' ? null : ['city' => $c['data']->city, 'region' => $c['data']->region, 'country' => $c['data']->country];
    if (!empty($cfg['test_mode'])) return null; // tests never call the outside service
    $ctx = stream_context_create(['http' => ['timeout' => 2, 'ignore_errors' => true]]);
    $j = @file_get_contents('http://ip-api.com/json/' . rawurlencode($ip) . '?fields=status,country,regionName,city', false, $ctx);
    $d = $j ? json_decode($j, true) : null;
    $place = ($d['status'] ?? '') === 'success'
      ? ['city' => mb_substr((string)($d['city'] ?? ''), 0, 60), 'region' => mb_substr((string)($d['regionName'] ?? ''), 0, 60), 'country' => mb_substr((string)($d['country'] ?? ''), 0, 60)]
      : ['city' => '', 'region' => '', 'country' => ''];
    if ($j !== false) $store->commit([(object)['op' => 'set', 'path' => $path, 'data' => (object)($place + ['at' => (object)['__st' => 1]])]]);
    return $place['city'] === '' ? null : $place;
  }
}
