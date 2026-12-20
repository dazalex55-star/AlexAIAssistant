import 'package:flutter_test/flutter_test.dart';
import 'package:alexai_assistant/main.dart';

void main() {
  test('production chat base', () {
    expect(Uri.parse(api).host, 'alexai-assistant-api.vercel.app');
  });
  test('wakes only at sentence boundaries', () {
    expect(spokenCommand('Hello Alex!'), isEmpty);
    expect(spokenCommand('Hey Ani, play a song.'), 'play a song');
    expect(spokenCommand('हे एलेक्स, गाना लगा दे।'), 'गाना लगा दे');
    expect(spokenCommand('Hey Alexander'), 'hey alexander');
  });
  test('clarifies only missing song titles', () {
    for (final phrase in [
      'gaana laga de',
      'gana lagade',
      'play a song',
      'गाना लगा दे',
    ]) {
      expect(isSongRequest(spokenCommand(phrase)), isTrue);
    }
    expect(isSongRequest('arz kiya hai'), isFalse);
  });
  test('cancel is explicit', () {
    expect(isStop(spokenCommand('Bas karo!')), isTrue);
    expect(isStop(spokenCommand('रहने दो।')), isTrue);
    expect(isStop('how can I stop a timer'), isFalse);
  });
}
