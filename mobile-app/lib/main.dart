import 'package:material_ui/material_ui.dart';
import 'package:speech_to_text/speech_to_text.dart';
import 'package:flutter_tts/flutter_tts.dart';
import 'package:url_launcher/url_launcher.dart';
import 'package:torch_light/torch_light.dart';
import 'package:http/http.dart' as http;
import 'package:supabase_flutter/supabase_flutter.dart';

import 'dart:convert';
import 'dart:async';

const api = 'https://alexai-assistant-api-alex-42f8.vercel.app';
const key = String.fromEnvironment('SUPABASE_PUBLISHABLE_KEY');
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
  Timer? timer;
  @override
  void initState() {
    super.initState();
    pulse = AnimationController(
      vsync: this,
      duration: const Duration(seconds: 2),
    )..repeat(reverse: true);
  }

  @override
  void dispose() {
    pulse.dispose();
    input.dispose();
    timer?.cancel();
    speech.stop();
    tts.stop();
    super.dispose();
  }

  Future<void> say(String s) async {
    if (mounted) setState(() => status = s);
    await tts.speak(s);
  }

  Future<void> listen() async {
    try {
      if (listening) {
        await speech.stop();
        if (mounted) setState(() => listening = false);
        return;
      }
      if (!await speech.initialize(
        onStatus: (s) {
          if (mounted && s == 'done') setState(() => listening = false);
        },
      )) {
        await say('Speech recognition unavailable');
        return;
      }
      setState(() {
        listening = true;
        status = "Listening for 'Hey Alex'...";
      });
      await speech.listen(
        onResult: (r) {
          if (r.finalResult) {
            if (mounted) setState(() => listening = false);
            command(r.recognizedWords);
          }
        },
      );
    } catch (e) {
      await say('Microphone unavailable');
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

  Future<void> command(String raw) async {
    final s = raw
        .toLowerCase()
        .replaceFirst(RegExp(r'^(hey|hello|hi) alex\s*'), '')
        .trim();
    try {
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
      } else if (s.isEmpty) {
        await say('How can I help?');
      } else {
        final r = await http
            .post(
              Uri.parse('$api/api/chat'),
              headers: headers,
              body: jsonEncode({'message': raw}),
            )
            .timeout(const Duration(seconds: 30));
        await say(
          r.statusCode == 200
              ? jsonDecode(r.body)['answer'].toString()
              : 'AI unavailable. Sign in and configure backend first.',
        );
      }
    } catch (e) {
      await say('Command unavailable');
    }
  }

  @override
  Widget build(BuildContext context) => Theme(
    data: ThemeData.dark(useMaterial3: true)
        .copyWith(scaffoldBackgroundColor: const Color(0xff080f20)),
    child: Scaffold(
      appBar: AppBar(
        title: const Text('AlexAI Assistant'),
        backgroundColor: const Color(0xff080f20),
      ),
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.all(20),
          children: [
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
                  hintText: 'Ask Alex',
                  suffixIcon: IconButton(
                    icon: const Icon(Icons.send),
                    onPressed: () => command(input.text),
                  ),
                ),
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
              const Text('Account'),
              if (key.isEmpty)
                const Text('Supabase publishable key required at build time')
              else ...[
                Text(
                  Supabase.instance.client.auth.currentUser?.email ??
                      'Not signed in',
                ),
                OutlinedButton(
                  onPressed: () async {
                    final email = TextEditingController();
                    await showDialog(
                      context: context,
                      builder: (c) => AlertDialog(
                        title: const Text('Email sign in'),
                        content: TextField(controller: email),
                        actions: [
                          TextButton(
                            onPressed: () async {
                              try {
                                await Supabase.instance.client.auth
                                    .signInWithOtp(email: email.text);
                                if (c.mounted) Navigator.pop(c);
                                await say('Check your email');
                              } catch (e) {
                                await say('Sign in failed');
                              }
                            },
                            child: const Text('Send link'),
                          ),
                        ],
                      ),
                    );
                    email.dispose();
                  },
                  child: const Text('Sign in'),
                ),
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
