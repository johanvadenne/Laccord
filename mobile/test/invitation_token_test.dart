import 'package:flutter_test/flutter_test.dart';
import 'package:laccord_mobile/domain/invitation_token.dart';

void main() {
  const token = 'Ab3_dEf-12345678';

  test('code seul', () {
    expect(extractInvitationToken(token), token);
    expect(extractInvitationToken('  $token \n'), token);
  });

  test('lien complet, chemin, avec paramètres ou ancre', () {
    expect(extractInvitationToken('https://app.vad-n.fr/rejoindre/$token'), token);
    expect(extractInvitationToken('http://localhost:3000/rejoindre/$token/'), token);
    expect(extractInvitationToken('/rejoindre/$token'), token);
    expect(extractInvitationToken('https://app.vad-n.fr/rejoindre/$token?utm=1#x'), token);
  });

  test('refus : trop court, caractères douteux, mauvais chemin, vide', () {
    for (final input in [
      '',
      '   ',
      'abc',
      'a' * 129,
      'code avec espaces 12345',
      'https://app.vad-n.fr/autre/$token',
      'https://app.vad-n.fr/$token',
      'https://app.vad-n.fr/rejoindre/',
      'https://app.vad-n.fr/rejoindre/court',
      'javascript:alert(1)',
      '../../etc/passwd',
      '$token;rm -rf',
      'https://app.vad-n.fr/rejoindre/$token/extra',
    ]) {
      expect(extractInvitationToken(input), isNull, reason: input);
    }
  });
}
