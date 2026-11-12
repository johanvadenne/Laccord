import 'package:flutter_test/flutter_test.dart';
import 'package:laccord_mobile/domain/debate_rules.dart';

import 'support/openapi.dart';

/// Les limites de saisie du client sont relues dans openapi.json.
void main() {
  final api = OpenApi.load();

  int? maxOf(String method, String path, String field) {
    final schema = api.requestSchema(method, path);
    final props = schema?['properties'] as Map<String, dynamic>?;
    final f = props?[field] as Map<String, dynamic>?;
    return f?['maxLength'] as int?;
  }

  final cases = <String, (String, String, String, int)>{
    'raison (texte)': ('POST', '/sujets/{sujetId}/arguments', 'text', DebateLimits.argumentText),
    'raison (détail)': ('POST', '/sujets/{sujetId}/arguments', 'detail', DebateLimits.argumentDetail),
    'réponse': ('POST', '/arguments/{argumentId}/replies', 'text', DebateLimits.reply),
    'signalement': ('POST', '/arguments/{argumentId}/report', 'commentaire', DebateLimits.reportComment),
    'question': ('POST', '/sujets/{sujetId}/questions', 'title', DebateLimits.questionTitle),
    'question (détail)': ('POST', '/sujets/{sujetId}/questions', 'detail', DebateLimits.questionDetail),
    'réponse à une question': ('POST', '/questions/{questionId}/responses', 'text', DebateLimits.questionResponse),
    'problème': ('POST', '/sujets/{sujetId}/problemes', 'title', DebateLimits.problemeTitle),
    'problème (détail)': ('POST', '/sujets/{sujetId}/problemes', 'detail', DebateLimits.problemeDetail),
    'solution': ('POST', '/problemes/{problemeId}/solutions', 'title', DebateLimits.solutionTitle),
    'solution (détail)': ('POST', '/problemes/{problemeId}/solutions', 'detail', DebateLimits.solutionDetail),
    'réponse à une solution': ('POST', '/solutions/{solutionId}/replies', 'text', DebateLimits.reply),
    'commentaire du vote': ('POST', '/sujets/{sujetId}/vote-final', 'commentaire', DebateLimits.voteComment),
    'sujet': ('POST', '/projects/{projectId}/sujets', 'title', DebateLimits.sujetTitle),
    'sujet (description)': ('POST', '/projects/{projectId}/sujets', 'description', DebateLimits.sujetDescription),
    'projet': ('POST', '/groups/{groupId}/projects', 'name', DebateLimits.projectName),
    'projet (pourquoi)': ('POST', '/groups/{groupId}/projects', 'pourquoi', DebateLimits.projectField),
    'choix': ('POST', '/sujets/{sujetId}/choix', 'title', DebateLimits.choixTitle),
    'option': ('POST', '/choix/{choixId}/options', 'label', DebateLimits.choixOption),
    'avantage': ('POST', '/choix-options/{optionId}/avantages-inconvenients', 'text', DebateLimits.choixItem),
    'refus': ('POST', '/sujets/{sujetId}/refuse', 'motif', DebateLimits.refusMotif),
    'masquage': ('POST', '/votes-finaux/{voteId}/masquer', 'motif', DebateLimits.maskMotif),
  };

  cases.forEach((name, c) {
    test('limite « $name » = contrat', () {
      expect(maxOf(c.$1, c.$2, c.$3), c.$4);
    });
  });

  test('longueur minimale d\'un nom de projet', () {
    final props = api.requestSchema('POST', '/groups/{groupId}/projects')!['properties'] as Map<String, dynamic>;
    expect((props['name'] as Map<String, dynamic>)['minLength'], DebateLimits.projectNameMin);
  });
}
