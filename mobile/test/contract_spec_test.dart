import 'package:flutter_test/flutter_test.dart';
import 'package:laccord_mobile/data/contract.dart';

void main() {
  final spec = ObjSpec(
    required: {
      'id': const StrSpec(),
      'n': const IntSpec(),
      'ok': const BoolSpec(),
      'kind': const EnumSpec(['A', 'B']),
      'note': const StrSpec(nullable: true),
      'items': ListSpec(const IntSpec()),
    },
    optional: {'extra': const StrSpec()},
  );

  Map<String, Object?> valid() => {
        'id': 'x',
        'n': 3,
        'ok': true,
        'kind': 'A',
        'note': null,
        'items': [1, 2],
      };

  test('un objet conforme est accepté, les champs inconnus sont ignorés', () {
    spec.validate(valid()..['inconnu'] = 1);
    spec.validate(valid()..['extra'] = 'e');
  });

  test('champ obligatoire manquant : FormatException nommant le champ', () {
    final json = valid()..remove('id');
    expect(
      () => spec.validate(json),
      throwsA(isA<FormatException>().having((e) => e.message, 'message', contains('id'))),
    );
  });

  test('énumération inconnue : tolérée à l\'exécution, rejetée en mode strict', () {
    spec.validate(valid()..['kind'] = 'C');
    strictEnumValidation = true;
    addTearDown(() => strictEnumValidation = false);
    expect(() => spec.validate(valid()..['kind'] = 'C'), throwsFormatException);
  });

  test('type incorrect, nullable interdit', () {
    expect(() => spec.validate(valid()..['n'] = '3'), throwsFormatException);
    expect(() => spec.validate(valid()..['id'] = null), throwsFormatException);
    expect(() => spec.validate(valid()..['kind'] = 3), throwsFormatException);
    expect(() => spec.validate(valid()..['items'] = [1, 'a']), throwsFormatException);
    expect(() => spec.validate(valid()..['extra'] = 5), throwsFormatException);
    expect(() => spec.validate('pas un objet'), throwsFormatException);
  });

  test('un entier valide peut s\'écrire 3.0 mais pas 3.5', () {
    spec.validate(valid()..['n'] = 3.0);
    expect(() => spec.validate(valid()..['n'] = 3.5), throwsFormatException);
  });
}
