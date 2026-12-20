import 'package:shared_preferences/shared_preferences.dart';
import 'package:xml/xml.dart';
import 'package:material_ui/material_ui.dart';
import 'package:speech_to_text/speech_to_text.dart';
import 'package:flutter_tts/flutter_tts.dart';
import 'package:url_launcher/url_launcher.dart';
import 'package:torch_light/torch_light.dart';
import 'package:http/http.dart' as http;
import 'package:supabase_flutter/supabase_flutter.dart';

import 'dart:convert';
import 'dart:async';

const api = 'https://alexai-assistant-api.vercel.app';
const key = String.fromEnvironment('SUPABASE_PUBLISHABLE_KEY');
const authCallback = 'in.alexai.a3://auth/callback';
String spokenCommand(String raw) => raw
    .trim()
    .toLowerCase()
    .replaceFirst(
      RegExp(
        r'^(?:(?:hey|hello|hi)[, ]+(?:alex|ani)|(?:हे|हेलो|हाय) (?:एलेक्स|एलेक्स्|अलेक्स|एनी|अनी))(?=$|[\s,!.?।])[, !.?।]*',
      ),
      '',
    )
    .replaceFirst(RegExp(r'[!.?।]+$'), '')
    .trim()
    .replaceAll(RegExp(r'\s+'), ' ');
bool isStop(String s) => const {
  'stop',
  'bye',
  'cancel',
  'bas karo',
  'rehne do',
  'chup ho jao',
  'बस करो',
  'रहने दो',
  'चुप हो जाओ',
}.contains(s);
bool isSongRequest(String s) =>
    RegExp(r'^(play (a )?song|gaa?na laga ?de|गाना लगा दे|गाना बजाओ)$')
        .hasMatch(s);

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  if (key.isNotEmpty) {
    await Supabase.initialize(
      url: 'https://ahufjihrigfcesqqoqhc.supabase.co',
      publishableKey: key,
    );
  }
  runApp(const MaterialApp(debugShowCheckedModeBanner: false, home: Alex()));
}

class Alex extends StatefulWidget {
  const Alex({super.key});
  @override
  State<Alex> createState() => _Alex();
}

class _Alex extends State<Alex> with SingleTickerProviderStateMixin {
  final speech = SpeechToText();
  final tts = FlutterTts();
  final input = TextEditingController();
  late final AnimationController pulse;
  bool listening = false;
  String status = 'Tap to speak', room = 'All';
  int tab = 0;
  List<dynamic> devices = [];
  Timer? timer, follow;
  bool ani = false, conversation = false, awaitingSong = false;
  int turn = 0;
  String city = 'New Delhi',
      filter = '',
      intent = 'Chat',
      appearance = 'Midnight Navy';
  Color accent = Colors.cyanAccent;
  final notes = <String>[], headlines = <String>[];
  final prefs = SharedPreferencesAsync();
  Future<void> restore() async {
    final items = await prefs.getStringList('a3.notes') ?? [];
    final saved = await prefs.getString('a3.city');
    final female = await prefs.getBool('a3.ani');
    final theme = await prefs.getString('a3.theme');
    final color = await prefs.getInt('a3.accent');
    if (mounted) {
      setState(() {
        notes.addAll(items);
        if (saved != null) city = saved;
        ani = female ?? false;
        appearance = theme ?? appearance;
        if (color != null) accent = Color(color);
      });
    }
  }

  Future<void> saveNotes(List<String> next) async {
    await prefs.setStringList('a3.notes', next);
    if (mounted) {
      setState(() {
        notes
          ..clear()
          ..addAll(next);
      });
    }
  }

  Future<String?> edit(String title, [String content = '']) async {
    var result = content;
    return showDialog<String>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(title),
        content: TextFormField(
          initialValue: content,
          maxLines: 4,
          minLines: 1,
          autofocus: true,
          onChanged: (v) => result = v,
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () {
              if (result.trim().isNotEmpty) Navigator.pop(ctx, result.trim());
            },
            child: const Text('Save'),
          ),
        ],
      ),
    );
  }

  Future<void> localWeather() async {
    final geo = await http
        .get(
          Uri.https('geocoding-api.open-meteo.com', '/v1/search', {
            'name': city,
            'count': '1',
          }),
        )
        .timeout(const Duration(seconds: 8));
    final location = jsonDecode(geo.body)['results'][0];
    final weather = await http
        .get(
          Uri.https('api.open-meteo.com', '/v1/forecast', {
            'latitude': location['latitude'].toString(),
            'longitude': location['longitude'].toString(),
            'current': 'temperature_2m,relative_humidity_2m',
            'timezone': 'auto',
          }),
        )
        .timeout(const Duration(seconds: 8));
    final d = jsonDecode(weather.body)['current'];
    await say(
      '$city. ${d['temperature_2m']} degrees Celsius. Humidity ${d['relative_humidity_2m']} percent.',
    );
  }

  Future<List<String>> feed(String topic, bool hi) async {
    try {
      final r = await http
          .get(
            Uri.https('news.google.com', '/rss/search', {
              'q': topic,
              'hl': hi ? 'hi' : 'en-IN',
              'gl': 'IN',
              'ceid': hi ? 'IN:hi' : 'IN:en',
            }),
          )
          .timeout(const Duration(seconds: 9));
      if (r.statusCode != 200) return [];
      return XmlDocument.parse(utf8.decode(r.bodyBytes))
          .findAllElements('item')
          .map((i) => i.getElement('title')?.innerText.trim() ?? '')
          .where((t) => t.isNotEmpty)
          .take(10)
          .toList();
    } catch (_) {
      return [];
    }
  }

  Future<void> news(bool hi) async {
    final groups = await Future.wait([feed('India', hi), feed(city, hi)]);
    final result = <String>{};
    for (int i = 0; i < 10; i++) {
      for (final group in groups) {
        if (i < group.length) result.add(group[i]);
      }
    }
    if (!mounted) return;
    setState(() {
      headlines
        ..clear()
        ..addAll(result.take(10));
      tab = 1;
    });
    await say(
      result.isEmpty
          ? 'No live headlines available.'
          : result.take(5).join('. '),
    );
  }

  void endConversation() {
    turn++;
    follow?.cancel();
    awaitingSong = false;
    conversation = false;
    speech.cancel();
    tts.stop();
    if (mounted) {
      setState(() {
        listening = false;
        status = 'Tap to speak';
      });
    }
  }

  void vip() {
    ScaffoldMessenger.of(context)
      ..hideCurrentMaterialBanner()
      ..showMaterialBanner(
        MaterialBanner(
          content: const Text('AlexAI VIP · ₹199 / month · 50% off'),
          actions: [
            TextButton(
              onPressed: () =>
                  ScaffoldMessenger.of(context).hideCurrentMaterialBanner(),
              child: const Text('Close'),
            ),
            TextButton(
              onPressed: () {
                ScaffoldMessenger.of(context).hideCurrentMaterialBanner();
                showModalBottomSheet<void>(
                  context: context,
                  builder: (ctx) => const SafeArea(
                    child: Padding(
                      padding: EdgeInsets.all(20),
                      child: Column(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          ListTile(
                            title: Text('Monthly VIP'),
                            trailing: Text('₹199'),
                          ),
                          ListTile(
                            title: Text('6 months'),
                            trailing: Text('₹699'),
                          ),
                          ListTile(
                            title: Text('Yearly Founder'),
                            trailing: Text('₹1,599'),
                          ),
                          Text(
                            'Plan preview. Access requires verified payment.',
                          ),
                        ],
                      ),
                    ),
                  ),
                );
              },
              child: const Text('Plans'),
            ),
          ],
        ),
      );
  }

  StreamSubscription<AuthState>? authEvents;
  @override
  void initState() {
    super.initState();
    if (key.isNotEmpty) {
      authEvents = Supabase.instance.client.auth.onAuthStateChange.listen(
        (data) {
          if (!mounted) return;
          setState(() {
            if (data.event == AuthChangeEvent.signedOut) {
              devices.clear();
              status = 'Signed out';
            } else if (data.event == AuthChangeEvent.signedIn) {
              status = 'Signed in';
            }
          });
        },
        onError: (Object e) {
          if (mounted) setState(() => status = 'Please sign in again.');
        },
      );
    }
    restore();
    pulse = AnimationController(
      vsync: this,
      duration: const Duration(seconds: 2),
    )..repeat(reverse: true);
  }

  @override
  void dispose() {
    authEvents?.cancel();
    pulse.dispose();
    input.dispose();
    timer?.cancel();
    follow?.cancel();
    turn++;
    speech.stop();
    tts.stop();
    super.dispose();
  }

  Future<void> say(String s) async {
    if (!mounted) return;
    final token = ++turn;
    follow?.cancel();
    setState(() {
      status = s;
      listening = false;
    });
    try {
      if (speech.isListening) await speech.cancel();
      await tts.stop();
      await tts.awaitSpeakCompletion(true);
      final hi = RegExp(
        r'[\u0900-\u097f]|\b(hai|kaise|kya|gaana|baje)\b',
        caseSensitive: false,
      ).hasMatch(s);
      final locale = hi ? 'hi-IN' : 'en-IN';
      await tts.setLanguage(locale);
      final voices = await tts.getVoices;
      if (voices is List) {
        for (final v in voices.whereType<Map>()) {
          final gender = v['gender']?.toString().toLowerCase();
          if (v['locale'] == locale &&
              gender == (ani ? 'female' : 'male') &&
              v['name'] is String) {
            await tts.setVoice({'name': v['name'] as String, 'locale': locale});
            break;
          }
        }
      }
      if (token != turn || !mounted) return;
      final completed = await tts.speak(s);
      if (token == turn && completed == 1 && conversation && mounted) {
        await listen(again: true);
      }
    } catch (_) {
      if (mounted && token == turn) {
        setState(() => status = '$s\nVoice unavailable.');
      }
    }
  }

  Future<void> listen({bool again = false}) async {
    if (!again && (speech.isListening || listening)) {
      endConversation();
      return;
    }
    final token = ++turn;
    try {
      if (!await speech.initialize(
        onStatus: (s) {
          if (mounted && s == 'done' && !speech.isListening) {
            setState(() => listening = false);
          }
        },
      )) {
        endConversation();
        if (mounted) {
          setState(() => status = 'Check microphone permissions in Settings.');
        }
        return;
      }
      if (!mounted || token != turn) return;
      setState(() {
        listening = true;
        conversation = true;
        if (!again) status = ani ? 'Say "Hey Ani"' : 'Say "Hey Alex"';
      });
      follow?.cancel();
      follow = Timer(const Duration(seconds: 15), () {
        if (token == turn && mounted) endConversation();
      });
      var submitted = false;
      await speech.listen(
        listenOptions: SpeechListenOptions(
          listenFor: const Duration(seconds: 15),
        ),
        onResult: (r) {
          if (!mounted || turn != token || submitted) return;
          if (r.finalResult && r.recognizedWords.trim().isNotEmpty) {
            submitted = true;
            follow?.cancel();
            setState(() => listening = false);
            command(r.recognizedWords);
          }
        },
      );
    } catch (_) {
      endConversation();
      if (mounted) setState(() => status = 'Microphone unavailable');
    }
  }

  Map<String, String> get headers => {
    'Authorization':
        'Bearer ${key.isEmpty ? '' : Supabase.instance.client.auth.currentSession?.accessToken ?? ''}',
    'Content-Type': 'application/json',
  };
  Future<void> refresh() async {
    try {
      final r = await http
          .get(Uri.parse('$api/api/devices'), headers: headers)
          .timeout(const Duration(seconds: 12));
      if (r.statusCode != 200) {
        await say('Sign in and connect your devices first');
        return;
      }
      if (mounted) {
        setState(() => devices = jsonDecode(r.body)['devices'] as List);
      }
    } catch (e) {
      await say('Device service unavailable');
    }
  }

  Future<void> control(dynamic d, String action, Object value) async {
    try {
      final r = await http
          .post(
            Uri.parse('$api/api/devices/control'),
            headers: headers,
            body: jsonEncode({
              'deviceId': d['id'],
              'action': action,
              'value': value,
            }),
          )
          .timeout(const Duration(seconds: 12));
      await say(
        r.statusCode == 202
            ? 'Command submitted'
            : 'Device command unavailable',
      );
      await refresh();
    } catch (e) {
      await say('Device service unavailable');
    }
  }

  Future<void> emailLogin() async {
    String email = '', password = '';
    final signup = await showDialog<bool>(
      context: context,
      builder: (c) => AlertDialog(
        title: const Text('Email and password'),
        content: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              TextField(
                keyboardType: TextInputType.emailAddress,
                autocorrect: false,
                decoration: const InputDecoration(labelText: 'Email'),
                onChanged: (v) => email = v.trim(),
              ),
              TextField(
                obscureText: true,
                autocorrect: false,
                enableSuggestions: false,
                decoration: const InputDecoration(labelText: 'Password'),
                onChanged: (v) => password = v,
              ),
            ],
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(c, true),
            child: const Text('Create account'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(c, false),
            child: const Text('Sign in'),
          ),
        ],
      ),
    );
    if (!mounted || signup == null) return;
    final auth = Supabase.instance.client.auth;
    try {
      if (email.isEmpty || password.isEmpty) throw const FormatException();
      if (signup) {
        await auth.signUp(
          email: email,
          password: password,
          emailRedirectTo: authCallback,
        );
      } else {
        await auth.signInWithPassword(email: email, password: password);
      }
      if (auth.currentUser?.emailConfirmedAt == null) {
        if (auth.currentSession != null) await auth.signOut();
        if (mounted) {
          setState(() => status = 'Check your email to verify your account.');
        }
      }
    } catch (_) {
      if (mounted) {
        setState(
          () => status =
              'Check your email and password, then verify your account.',
        );
      }
    }
  }

  Future<void> googleLogin() async {
    try {
      final opened = await Supabase.instance.client.auth.signInWithOAuth(
        OAuthProvider.google,
        redirectTo: authCallback,
      );
      if (!opened) throw StateError('Browser unavailable');
    } catch (_) {
      if (mounted) {
        setState(
          () => status = 'Google sign-in unavailable. Try email and password.',
        );
      }
    }
  }

  Future<void> command(String raw) async {
    final s = spokenCommand(raw);
    if (raw.trim().isEmpty) return;
    try {
      if (isStop(s)) {
        endConversation();
        return;
      }
      if (s.isEmpty) {
        await say(ani ? 'जी, बोलिए।' : 'Yes sir');
        return;
      }
      if (awaitingSong) {
        awaitingSong = false;
        final u = Uri.https('www.youtube.com', '/results', {
          'search_query': raw,
        });
        if (!await launchUrl(u, mode: LaunchMode.externalApplication)) {
          await say('Unable to open search.');
        } else {
          endConversation();
        }
        return;
      }
      if (isSongRequest(s)) {
        awaitingSong = true;
        await say(
          s.startsWith('play')
              ? 'Which song should I play?'
              : 'कौनसा गाना बजाऊँ?',
        );
        return;
      }
      if (s.startsWith('note likho ') || s.startsWith('take a note ')) {
        await saveNotes([
          raw.replaceFirst(
            RegExp(r'^.*?(note likho|take a note)\s+', caseSensitive: false),
            '',
          ),
          ...notes,
        ]);
        await say('Note saved on this device.');
        return;
      }
      if (RegExp(r'^(news batao|aaj ki news sunao|latest news|आज की खबरें)$')
          .hasMatch(s)) {
        await news(s != 'latest news');
        return;
      }
      if (s == 'weather' || s == 'weather batao') {
        await localWeather();
        return;
      }
      if (intent == 'Support' &&
          RegExp(r'\b(mic|wake|microphone)\b').hasMatch(s)) {
        await say(
          'Allow microphone access in Settings, tap the orb and speak. Tap again to stop.',
        );
        return;
      }
      if (intent == 'Support' && s.contains('vip')) {
        await say(
          'VIP access requires confirmed payment. A reference number cannot unlock access.',
        );
        return;
      }
      if (intent == 'Support' && s.contains('device')) {
        await say(
          'Sign in and open Devices. Refresh to check connected devices.',
        );
        return;
      }
      if (s == 'torch on' || s == 'flashlight on') {
        await TorchLight.enableTorch();
        await say('Torch on');
      } else if (s == 'torch off' || s == 'flashlight off') {
        await TorchLight.disableTorch();
        await say('Torch off');
      } else if (s.contains('youtube') ||
          s.startsWith('play song') ||
          s.contains('spotify')) {
        final spotify = s.contains('spotify');
        final q = s
            .replaceAll(RegExp(r'open youtube|play song|spotify|youtube'), '')
            .trim();
        final u = spotify
            ? Uri.https('open.spotify.com', '/search/$q')
            : Uri.https(
                'www.youtube.com',
                q.isEmpty ? '/' : '/results',
                q.isEmpty ? null : {'search_query': q},
              );
        if (!await launchUrl(u, mode: LaunchMode.externalApplication)) {
          await say('Cannot open music app');
        }
      } else if (s.startsWith('timer ')) {
        final n = int.tryParse(RegExp(r'\d+').firstMatch(s)?.group(0) ?? '');
        if (n == null || n < 1 || n > 120) {
          await say('Choose one to 120 minutes');
          return;
        }
        timer?.cancel();
        timer = Timer(Duration(minutes: n), () => say('Timer finished'));
        await say('Timer set for $n minutes while app is running');
      } else if (s == 'lights off') {
        await refresh();
        for (final d in devices.where((d) => d['kind'] == 'light')) {
          await control(d, 'power', false);
        }
      } else {
        final r = await http
            .post(
              Uri.parse('$api/api/chat'),
              headers: headers,
              body: jsonEncode({
                'message': intent == 'Study Hub'
                    ? 'Teach step by step in the student language. $raw'
                    : intent == 'Support'
                    ? 'Help with AlexAI troubleshooting. $raw'
                    : raw,
              }),
            )
            .timeout(const Duration(seconds: 30));
        await say(
          r.statusCode == 200
              ? jsonDecode(r.body)['answer'].toString()
              : r.statusCode == 401
              ? 'Sign in under Settings for cloud replies.'
              : 'The cloud is unavailable. You can still use local notes and timers.',
        );
      }
    } catch (e) {
      await say('Command unavailable');
    }
  }

  @override
  Widget build(BuildContext context) => Theme(
    data: ThemeData(
      useMaterial3: true,
      colorSchemeSeed: accent,
      brightness: appearance == 'Frosted Light'
          ? Brightness.light
          : Brightness.dark,
      scaffoldBackgroundColor: switch (appearance) {
        'Pure OLED' => Colors.black,
        'Deep Obsidian' => const Color(0xff12151b),
        'Frosted Light' => const Color(0xfff2f6ff),
        _ => const Color(0xff080f20),
      },
    ),
    child: Scaffold(
      appBar: AppBar(
        title: const Text('AlexAI Assistant'),
        actions: [
          TextButton(
            onPressed: () {
              endConversation();
              setState(() => ani = !ani);
              prefs.setBool('a3.ani', ani);
            },
            child: Text(ani ? 'ANI' : 'ALEX'),
          ),
          IconButton(
            tooltip: 'VIP Pass',
            onPressed: vip,
            icon: const Icon(Icons.workspace_premium_outlined),
          ),
        ],
      ),
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.all(20),
          children: [
            if (tab == 1) ...[
              Wrap(
                spacing: 8,
                children: [
                  for (final label in ['Chat', 'Study Hub', 'Support'])
                    ChoiceChip(
                      label: Text(label),
                      selected: intent == label,
                      onSelected: (_) => setState(() => intent = label),
                    ),
                ],
              ),
              const SizedBox(height: 16),
              SelectableText(status),
            ],
            if (tab == 0 || tab == 1)
              Wrap(
                spacing: 6,
                children: [
                  ActionChip(
                    label: Text(city),
                    onPressed: () async {
                      final v = await edit('Your city', city);
                      if (v != null && mounted) {
                        setState(() => city = v);
                        await prefs.setString('a3.city', v);
                      }
                    },
                  ),
                  ActionChip(
                    label: const Text('Weather'),
                    onPressed: () => command('weather'),
                  ),
                  ActionChip(
                    label: const Text('India + city news'),
                    onPressed: () => command('latest news'),
                  ),
                  ActionChip(
                    label: const Text('हिंदी समाचार'),
                    onPressed: () => command('news batao'),
                  ),
                ],
              ),
            if (tab == 0 || tab == 2) ...[
              const SizedBox(height: 24),
              Center(
                child: AnimatedBuilder(
                  animation: pulse,
                  builder: (c, w) => GestureDetector(
                    onTap: listen,
                    child: Container(
                      width: 190,
                      height: 190,
                      decoration: BoxDecoration(
                        shape: BoxShape.circle,
                        gradient: const RadialGradient(
                          colors: [Color(0xff1669a9), Color(0xff101b40)],
                        ),
                        boxShadow: [
                          BoxShadow(
                            color: Colors.cyan.withValues(
                              alpha: .25 + pulse.value * .35,
                            ),
                            blurRadius: 30 + pulse.value * 20,
                          ),
                        ],
                      ),
                      child: Row(
                        mainAxisAlignment: MainAxisAlignment.center,
                        children: List.generate(
                          11,
                          (i) => Container(
                            width: 5,
                            height: 20 + ((i * 13) % 55) * (0.5 + pulse.value),
                            margin: const EdgeInsets.all(3),
                            decoration: BoxDecoration(
                              color: Colors.cyanAccent,
                              borderRadius: BorderRadius.circular(8),
                            ),
                          ),
                        ),
                      ),
                    ),
                  ),
                ),
              ),
              const SizedBox(height: 28),
              Text(status, textAlign: TextAlign.center),
              const SizedBox(height: 20),
              SingleChildScrollView(
                scrollDirection: Axis.horizontal,
                child: Row(
                  children:
                      ['Play Song', 'Open YouTube', 'Lights OFF', 'Torch ON']
                          .map(
                            (s) => Padding(
                              padding: const EdgeInsets.only(right: 8),
                              child: ActionChip(
                                label: Text(s),
                                onPressed: () => command(s),
                              ),
                            ),
                          )
                          .toList(),
                ),
              ),
            ],
            if (tab == 0 || tab == 1) ...[
              const SizedBox(height: 20),
              TextField(
                controller: input,
                decoration: InputDecoration(
                  hintText: ani ? 'Ask Ani' : 'Ask Alex',
                  suffixIcon: IconButton(
                    icon: const Icon(Icons.send),
                    onPressed: () => command(input.text),
                  ),
                ),
              ),
            ],
            if (tab == 1) ...[
              ListTile(
                contentPadding: EdgeInsets.zero,
                title: const Text('Notes'),
                trailing: IconButton(
                  icon: const Icon(Icons.add),
                  onPressed: () async {
                    final v = await edit('New note');
                    if (v != null) await saveNotes([v, ...notes]);
                  },
                ),
              ),
              TextField(
                decoration: const InputDecoration(labelText: 'Search notes'),
                onChanged: (v) => setState(() => filter = v.toLowerCase()),
              ),
              for (int i = 0; i < notes.length; i++)
                if (notes[i].toLowerCase().contains(filter))
                  ListTile(
                    title: Text(notes[i]),
                    onTap: () async {
                      final v = await edit('Edit note', notes[i]);
                      if (v != null) await saveNotes([...notes]..[i] = v);
                    },
                    trailing: IconButton(
                      icon: const Icon(Icons.delete_outline),
                      onPressed: () async {
                        final ok = await showDialog<bool>(
                          context: context,
                          builder: (c) => AlertDialog(
                            title: const Text('Delete this note?'),
                            actions: [
                              TextButton(
                                onPressed: () => Navigator.pop(c, false),
                                child: const Text('Cancel'),
                              ),
                              TextButton(
                                onPressed: () => Navigator.pop(c, true),
                                child: const Text('Delete'),
                              ),
                            ],
                          ),
                        );
                        if (ok == true) {
                          await saveNotes([...notes]..removeAt(i));
                        }
                      },
                    ),
                  ),
              for (final item in headlines)
                Card(
                  child: ListTile(title: Text(item), onTap: () => say(item)),
                ),
            ],
            if (tab == 0 || tab == 3) ...[
              const SizedBox(height: 24),
              Row(
                children: [
                  const Expanded(
                    child: Text(
                      'Smart Home',
                      style: TextStyle(
                        fontSize: 22,
                        fontWeight: FontWeight.bold,
                      ),
                    ),
                  ),
                  IconButton(
                    onPressed: refresh,
                    icon: const Icon(Icons.refresh),
                  ),
                ],
              ),
              Wrap(
                spacing: 8,
                children: ['All', 'Bedroom', 'Living Room']
                    .map(
                      (r) => ChoiceChip(
                        label: Text(r),
                        selected: room == r,
                        onSelected: (_) => setState(() => room = r),
                      ),
                    )
                    .toList(),
              ),
              if (devices.isEmpty)
                const Padding(
                  padding: EdgeInsets.all(16),
                  child: Text(
                    'No connected devices. Refresh after signing in.',
                  ),
                ),
              for (final d in devices.where(
                (d) => room == 'All' || d['room'] == room,
              ))
                deviceCard(d),
            ],
            if (tab == 4) ...[
              const Text('Appearance'),
              Wrap(
                spacing: 6,
                children: [
                  for (final t in [
                    'Midnight Navy',
                    'Deep Obsidian',
                    'Pure OLED',
                    'Frosted Light',
                  ])
                    ChoiceChip(
                      label: Text(t),
                      selected: t == appearance,
                      onSelected: (_) {
                        setState(() => appearance = t);
                        prefs.setString('a3.theme', t);
                      },
                    ),
                ],
              ),
              Wrap(
                children: [
                  for (final c in [
                    Colors.cyanAccent,
                    Colors.greenAccent,
                    Colors.amber,
                    Colors.redAccent,
                  ])
                    IconButton(
                      icon: Icon(Icons.circle, color: c),
                      onPressed: () {
                        setState(() => accent = c);
                        prefs.setInt('a3.accent', c.toARGB32());
                      },
                    ),
                ],
              ),
              const SizedBox(height: 20),
              const Text('Account'),
              if (key.isEmpty)
                const Text('Supabase publishable key required at build time')
              else ...[
                Text(
                  Supabase.instance.client.auth.currentUser?.email ??
                      'Not signed in',
                ),
                if (Supabase.instance.client.auth.currentUser != null)
                  OutlinedButton(
                    onPressed: () async {
                      await Supabase.instance.client.auth.signOut();
                      if (mounted) setState(() {});
                    },
                    child: const Text('Sign out'),
                  ),
                if (Supabase.instance.client.auth.currentUser == null) ...[
                  FilledButton(
                    onPressed: googleLogin,
                    child: const Text('Continue with Google (Gmail)'),
                  ),
                  OutlinedButton(
                    onPressed: emailLogin,
                    child: const Text('Email and password'),
                  ),
                ],
                Text(status),
              ],
            ],
          ],
        ),
      ),
      bottomNavigationBar: NavigationBar(
        selectedIndex: tab,
        onDestinationSelected: (i) {
          setState(() => tab = i);
          if (i == 3) refresh();
        },
        destinations: const [
          NavigationDestination(icon: Icon(Icons.home), label: 'Home'),
          NavigationDestination(icon: Icon(Icons.chat), label: 'Chat'),
          NavigationDestination(icon: Icon(Icons.mic), label: 'Voice'),
          NavigationDestination(icon: Icon(Icons.devices), label: 'Devices'),
          NavigationDestination(icon: Icon(Icons.person), label: 'Profile'),
        ],
      ),
    ),
  );
  Widget deviceCard(dynamic d) {
    final raw = d['device_states'];
    final state = raw is List ? (raw.isEmpty ? {} : raw.first) : (raw ?? {});
    final kind = d['kind'];
    final action = kind == 'light'
        ? 'brightness'
        : kind == 'fan'
        ? 'speed'
        : 'temperature';
    final min = kind == 'light'
        ? 0.0
        : kind == 'fan'
        ? 1.0
        : 18.0;
    final max = kind == 'light'
        ? 100.0
        : kind == 'fan'
        ? 5.0
        : 30.0;
    final v = (state[action] as num?)?.toDouble() ?? min;
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Column(
          children: [
            ListTile(
              leading: Icon(
                kind == 'light'
                    ? Icons.lightbulb
                    : kind == 'fan'
                    ? Icons.air
                    : kind == 'ac'
                    ? Icons.ac_unit
                    : Icons.power,
              ),
              title: Text(d['name'].toString()),
              subtitle: Text(d['room'].toString()),
              trailing: Switch(
                value: state['power'] == true,
                onChanged: (v) => control(d, 'power', v),
              ),
            ),
            if (kind != 'plug')
              Slider(
                value: v.clamp(min, max).toDouble(),
                min: min,
                max: max,
                divisions: (max - min).toInt(),
                label: v.round().toString(),
                onChanged: (x) {
                  setState(() => state[action] = x);
                },
                onChangeEnd: (x) => control(d, action, x.round()),
              ),
          ],
        ),
      ),
    );
  }
}
