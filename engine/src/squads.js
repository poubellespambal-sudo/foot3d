// Stylised art direction for the supplied match. Proportions are visual
// estimates, not measured player data. Same profile in every action.
const MATCH_SQUADS = {
  fra26: {
    name: 'France', color: '#123577', shorts: '#f5f7fb', socks: '#d62239', keeper: '#109451', trim: '#f8fafc',
    // Name, stature in cm, width factor, complexion, cut, hair, boots, beard
    members: {
      16: ['Maignan',191,1.08,'#693e2d','crop','#191616','#e9edeb',1],
      5: ['Koundé',179,.98,'#804931','braids','#181417','#f0f3ff'],
      4: ['Upamecano',186,1.1,'#563427','crop','#171316','#131721',1],
      17: ['Saliba',192,1.05,'#945535','fade','#211817','#ff5e7d',1],
      26: ['Lacroix',190,1,'#90563b','fade','#201716','#ff5475'],
      3: ['Digne',178,.99,'#d49a73','sweep','#805a3b','#ff4492',1],
      8: ['Tchouaméni',187,1.04,'#613a2a','coils','#19161a','#f0faff'],
      14: ['Rabiot',188,1,'#dca47d','bun','#38251c','#f0f2ed',1],
      6: ['Koné',185,1.03,'#653727','locks','#241a18','#ff8035'],
      7: ['Dembélé',178,.93,'#5b3326','crop','#161215','#fb6e3a',1],
      11: ['Olise',184,.96,'#a46745','braids','#20171b','#f2f5ef'],
      12: ['Barcola',182,.94,'#9b5b3e','locks','#2c1f1b','#ff8447'],
      20: ['Doué',181,1,'#82492d','fade','#191317','#ff486b'],
      10: ['Mbappé',178,1.04,'#a36644','crop','#201a19','#ebff61'],
    },
  },
  esp26: {
    name: 'Espagne', color: '#faf4e5', shorts: '#780f2d', socks: '#faf4e5', keeper: '#ffcb13', trim: '#821436',
    members: {
      23: ['Simón',190,1.05,'#d39971','sweep','#392920','#fcfcf2',1],
      12: ['Porro',173,1,'#c78862','fade','#312019','#ff753b',1],
      22: ['Cubarsí',184,.99,'#e2af8d','waves','#573829','#7addff'],
      14: ['Laporte',189,1.04,'#d19a77','sweep','#47372e','#f2f6ec',1],
      24: ['Cucurella',173,.98,'#d29672','mane','#2b1d18','#ff509e',1],
      16: ['Rodri',191,1.05,'#cd906a','crop','#30231f','#f6f7fa'],
      8: ['Fabián',189,.99,'#dba278','sweep','#483126','#66ebe1',1],
      19: ['Yamal',180,.94,'#925638','band','#332620','#f7f9ee'],
      10: ['Olmo',179,.97,'#da9d78','bleach','#d7cba8','#ff583d'],
      15: ['Baena',174,1,'#ca906e','waves','#352521','#a5ef3f',1],
      21: ['Oyarzabal',181,.99,'#dea47b','sweep','#462f25','#162541',1],
    },
  },
};

function matchProfile(squad, number, name) {
  const row = MATCH_SQUADS[squad]?.members?.[number];
  if (!Array.isArray(row) || row[0] !== name) return null;
  const [print, height, width, skin, style, hair, boot, beard] = row;
  return {print, height, width, skin, style, hair, boot, beard};
}

function playerKit(team,profile,keeper,side) {
  const full = keeper && team.squad;
  const shirt = keeper ? (team.keeper || (side==='home'?'#a3e635':'#f97316')) : team.color;
  return {profile, squad:team.squad, trim:keeper?null:team.trim, shirt,
    shorts:full?shirt:team.shorts||'#15181e',
    socks:full?shirt:keeper?'#15181e':team.socks||team.color};
}
