import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:laccord_mobile/presentation/debate/debate_fields.dart';

void main() {
  test('le limiteur coupe en unités UTF-16 sans scinder un emoji', () {
    const limiter = Utf16LengthLimiter(5);
    final emoji = String.fromCharCodes([0x1F600]);
    final value = limiter.formatEditUpdate(
      TextEditingValue.empty,
      TextEditingValue(text: 'ab$emoji$emoji'),
    );
    expect(value.text, 'ab$emoji');
    expect(value.text.length, 4);
    final plain = limiter.formatEditUpdate(TextEditingValue.empty, const TextEditingValue(text: 'abcdefgh'));
    expect(plain.text, 'abcde');
  });

  testWidgets('le champ n\'accepte jamais plus d\'unités UTF-16 que la limite du serveur', (tester) async {
    final controller = TextEditingController();
    addTearDown(controller.dispose);
    await tester.pumpWidget(MaterialApp(
      home: Scaffold(body: DebateTextField(controller: controller, label: 'Texte', max: 6)),
    ));
    final emoji = String.fromCharCodes([0x1F600]);
    await tester.enterText(find.byType(TextField), emoji * 5);
    await tester.pump();
    expect(controller.text.length, lessThanOrEqualTo(6));
    expect(controller.text, emoji * 3);
    expect(find.text('6 sur 6 caractères'), findsOneWidget);
  });
}
