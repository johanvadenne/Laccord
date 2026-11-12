import 'package:flutter_test/flutter_test.dart';

import 'support/local_only.dart';

void main() {
  test('adresses locales acceptées', () {
    expect(nonLocalHostError('http://127.0.0.1:3201'), isNull);
    expect(nonLocalHostError('http://localhost:3000'), isNull);
    expect(nonLocalHostError('http://LOCALHOST:3000/'), isNull);
    expect(nonLocalHostError(''), isNull, reason: 'non fourni : ignoré par l\'appelant');
  });

  test('tout autre hôte est refusé', () {
    for (final bad in const [
      'https://api.vad-n.fr',
      'http://192.168.1.10:3000',
      'http://127.0.0.1.evil.test',
      'http://localhost.evil.test',
      'http://user@127.0.0.1:3000',
      'ftp://127.0.0.1',
      '127.0.0.1:3201',
      'http://[::1]:3000',
    ]) {
      expect(nonLocalHostError(bad), isNotNull, reason: bad);
    }
  });
}
