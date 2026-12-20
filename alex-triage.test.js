const help=require('./app/alex-local-support'),a=require('assert/strict');
for(const q of ['Hey Alex mic nahi sun raha','mic nhe sunraha','microphone not listening','alex galat sunta ha'])a.match(help(q),/Voice Orb/);
for(const q of ['song change nhe hua','gaana nahi baj raha','video not playing','music not changing'])a.match(help(q),/Retry video/);
for(const q of ['open youtube','gaana change karo','play sad song','what is music'])a.equal(help(q),undefined);
console.log('12 local routing PASS');