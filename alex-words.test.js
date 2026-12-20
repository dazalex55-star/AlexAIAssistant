const fs=require('fs'),assert=require('node:assert/strict'),p='E:/AlexAI/Temp/words-'+process.pid+'.json',create=require('./app/music-words').create;
const d=create(p);
try{
assert.equal(d.correct('Alfhaz'),'Alfhaz');
assert.equal(d.save('alfhaz = Alfaaz\nspot = dot\nspot ify = Spotify\n??? = Lata').count,4);
assert.equal(d.correct('ALFHAZ karaoke'),'Alfaaz karaoke');
assert.equal(d.correct('spot ify'),'Spotify');
assert.equal(d.correct('spotlight'),'spotlight');
assert.equal(d.correct('??? song'),'Lata song');
assert.ok(d.save('broken').error);
assert.ok(d.save('a=b\nA=c').error);
assert.equal(create(p).correct('alfhaz'),'Alfaaz');
assert.equal(d.save('').count,0);
assert.equal(create(p).correct('alfhaz'),'alfhaz');
console.log('11 dictionary PASS')
}finally{fs.rmSync(p,{force:true})}