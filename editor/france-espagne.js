// Coordinates are in metres, with positive y towards the far touchline.
// Offsets refer to the supplied 640×360 edit, not to the stadium clock.
// Sparse keys are intentionally kept editable. No TV images are included.
const MATCH_ACTIONS = ['centre','penalty','porro'];

function matchKits() {
  function kit(squad) {
    const {members, ...colours} = MATCH_SQUADS[squad];
    return {squad, ...colours};
  }
  return {home:kit('fra26'), away:kit('esp26')};
}

// The solved TV camera, in the format the editor uses for its own tracking.
function porroCamera() {
  const segments=PORRO_ACTION.camera.map(({pitch,samples})=>({pitch,samples:samples.map(([t,...uv])=>
    ({t,img:pitch.map((_,i)=>[uv[2*i],uv[2*i+1]])}))}));
  const start=segments[0].samples[0].t, end=segments.at(-1).samples.at(-1).t;
  return {w:640,h:360,start,end,partial:false,segments};
}

function matchProject(action) {
  const P = emptyProject();
  P.teams = matchKits();
  P.reconstruction = 'Reconstitution tactique à partir du résumé. Positions, contacts et hauteurs estimés, déplacements hors champ extrapolés.';
  const ids = {};
  // Each row has a shirt number followed by pairs of coordinates at the
  // shared instants. Insert extra keys on individual tracks for contacts.
  function formation(team, times, rows) {
    const {members} = MATCH_SQUADS[P.teams[team].squad];
    for (const [num,...xy] of rows) {
      const uid = newUid(), ref = (team==='home'?'H':'A')+num;
      const p = {uid,team,num,name:members[num][0],gk:num===(team==='home'?16:23)};
      ids[ref] = p;
      P.players.push(p);
      P.keys[uid] = times.map((t,i)=>({t,x:xy[2*i],y:xy[2*i+1]}));
    }
  }
  function key(ref,t,x,y) {
    const track = P.keys[ids[ref].uid];
    track.push({t,x,y});
    track.sort((a,b)=>a.t-b.t);
  }
  function ball(t,x,y,z=0,loft=0) { P.ball.push({t,x,y,z,loft,owner:null}); }
  function carry(t,ref,loft=0) { P.ball.push({t,owner:ids[ref].uid,x:0,y:0,z:0,loft}); }
  function mark(t,label) { P.moments.push({t,label}); }
  function focus(ref) { return {type:'highlight',player:ids[ref].uid,label:ids[ref].name,color:'#ffdb52'}; }
  function pauseAt(t,text,graphic) {
    const start=r2(t-.46), end=r2(t+.45);
    P.annotations.push({type:'freeze',t,duration:2.2},{type:'text',start,end,text},{start,end,...graphic});
  }
  function slow(start,end,rate) { P.annotations.push({type:'slowmo',start,end,rate}); }

  if (action==='centre') {
    P.title = 'France – Espagne · Du centre de Cucurella au duel Digne–Yamal';
    P.duration=10; P.video.offset=74;
    const times=[0,2,4,6.8,8.2,10];
    formation('home',times,[
      [16,5,34, 3.8,33, 2.4,32, 2.1,35.8, 2.4,36, 2.6,36],
      [5,29,17, 21,18, 12,20, 7,23, 7,24, 7,25],
      [4,28,30, 20,31, 12,32, 7,33, 7,34, 8,35],
      [17,31,41, 22,40, 13,40, 8,42, 8,44, 9,45],
      [3,33,52, 23,51, 15,50, 11.6,51, 11.4,52.4, 12,52],
      [8,36,28, 27,26, 18,25, 12,26, 11,27, 11,28],
      [14,39,42, 31,41, 25,40, 20,40, 19,41, 18,42],
      [11,33,11, 25,10, 17,9, 14,12, 14,13, 14,14],
      [12,42,55, 37,55, 32,54, 29,53, 28,53, 26,53],
      [7,49,32, 44,32, 41,32, 39,32, 38,32, 37,32],
      [10,53,45, 50,45, 48,45, 46,45, 45,45, 45,46],
    ]);
    formation('away',times,[
      [23,87,34, 86,34, 85,34, 84,34, 84,34, 84,34],
      [24,31,2, 22,3, 14.5,5.6, 14,8, 15,10, 16,13],
      [14,54,19, 51,20, 49,20, 47,20, 46,20, 45,20],
      [22,58,40, 55,40, 53,40, 51,40, 50,40, 49,40],
      [12,48,62, 42,61, 36,61, 30,60, 28,60, 27,59],
      [16,45,31, 40,31, 36,32, 33,33, 32,34, 31,35],
      [8,44,16, 36,17, 28,17, 23,18, 22,19, 21,20],
      [15,32,17, 23,21, 14,25, 11,29, 11,30, 11,31],
      [10,40,38, 34,40, 29,42, 24,45, 22,46, 21,46],
      [21,33,41, 24,40, 15,40, 9,44, 8,46, 8,47],
      [19,40,65, 33,64, 25,63, 16,60, 10.9,53, 7.7,51.9],
    ]);
    key('A24',1.8,22.9,2.9); key('A24',4.15,14.2,5.8);
    key('A19',7.65,13.8,55.7); key('A19',8.65,8.6,52.1);
    key('H3',7.6,11.8,52); key('H3',8.06,11.66,52.45);
    ids.A19.motion={type:'fall',t:8.13};
    carry(0,'A8'); carry(.42,'A8',.22); carry(1.8,'A24');
    carry(3.26,'A24'); ball(4.12,14,6.17,0,4.65);
    ball(6.96,11.55,51.55,1.51,1.24); ball(8.13,11.4,52.92,.76,.12);
    ball(8.66,9.55,51.22,0,.37); ball(9.38,7.56,49.34,0,.13); ball(10,6.1,48.1);
    mark(.42,'Ouverture à gauche'); mark(1.8,'Cucurella reçoit près de la touche');
    mark(4.12,'Centre vers le côté opposé'); mark(6.96,'Ballon au-dessus de Digne'); mark(8.13,'Duel avec Yamal');
    pauseAt(1.8,'Regarde la largeur que garde Cucurella.',focus('A24'));
    pauseAt(4.12,'Le centre traverse toute la surface.',{type:'arrow',from:[14,6.2],to:[11.55,51.55],curve:.04});
    pauseAt(7.7,'Yamal arrive lancé dans le dos de Digne.',focus('A19'));
    slow(7.8,8.85,.45);
  } else if (action==='penalty') {
    P.title='France – Espagne · Oyarzabal prend Maignan à contre-pied';
    P.duration=6; P.video.offset=134;
    const times=[0,4.12,6];
    formation('home',times,[
      [16,.18,34, .18,34.1, 1.1,36.75],
      [5,16.9,20, 16.8,20.5, 9,24],
      [4,17,24, 16.8,24.5, 8,28],
      [17,17.2,42.4, 16.8,42, 9,39.2],
      [3,17.9,48, 17.1,47.5, 11,43],
      [8,18,27.3, 17.7,27.4, 11.5,31],
      [14,19.5,39.7, 19,39.5, 12.5,37],
      [11,20.7,32.3, 20.6,32.4, 19.8,32.4],
      [12,24,45, 23,45, 22,45],
      [7,35,29, 35,29, 34,29],
      [10,49,37, 49,37, 48,37],
    ]);
    formation('away',times,[
      [23,89,34, 89,34, 89,34],
      [24,17,16, 16.9,16, 15,17],
      [14,49,24, 49,24, 49,24],
      [22,52,39, 52,39, 52,39],
      [12,35,55, 35,55, 34,55],
      [16,22,29, 21.8,29, 17,30],
      [8,18,22, 16.9,22.5, 7,25],
      [15,18,45.6, 17,45.8, 10,41],
      [10,20.5,41, 19.6,41.2, 12,39],
      [21,17.5,37, 11.5,34.05, 6,30],
      [19,17.8,51, 17.5,50, 11,46],
    ]);
    key('A21',2.24,17.5,37); key('A21',3.3,14.25,35.2); key('A21',3.75,13.4,34.8);
    key('H16',4.53,.61,35.38); key('H16',4.89,.9,36.42);
    ids.A21.motion={touch:{t:4.12,side:1}};
    ids.H16.motion={type:'dive',t:4.15,side:1};
    ball(0,11,34); ball(4.12,11,34,0,.15); ball(4.62,-.22,31.12,.32);
    ball(4.7,-1.62,30.85,.22); ball(4.93,-1.03,31.04,0,.14); ball(5.3,-.56,31.26,0,.05); ball(6,-.36,31.5);
    mark(2.24,'Départ de la course'); mark(3.3,'Rupture de rythme'); mark(4.12,'Frappe du gauche'); mark(4.62,'But du 0–1');
    pauseAt(3.48,'Regarde les derniers pas du tireur.',focus('A21'));
    pauseAt(4.39,'Maignan part de l’autre côté.',focus('H16'));
    slow(3.7,4.85,.45);
  } else if (action==='porro') {
    // The whole action, from Laporte to the net. See porro.js for the source
    // of the positions; the ball is keyed pass by pass from the same picture.
    P.title='France – Espagne · Le but de Porro, de Laporte au 0-2';
    P.duration=PORRO_ACTION.duration; P.video.offset=PORRO_ACTION.offset; P.score=[0,1];
    P.reconstruction='Reconstitution tactique : positions mesurées sur l’image télé (à 0,5 m près), joueurs hors champ et hauteurs du ballon estimés.';
    for (const [team,prefix,order] of [['home','H',[16,5,26,4,3,8,6,11,20,7,10]],['away','A',[23,14,22,24,16,8,15,19,21,10,12]]])
      formation(team,[],order.map(num=>[num]));
    for (const [ref,flat] of Object.entries(PORRO_ACTION.tracks))
      for (let i=0; i<flat.length; i+=3) P.keys[ids[ref].uid].push({t:flat[i],x:flat[i+1],y:flat[i+2]});
    P.cameraTrack=porroCamera();
    ids.A10.motion={type:'fall',t:44.24,touch:{t:44.16,side:-1}};
    ids.A12.motion={touch:{t:46.56,side:-1}};
    ids.H16.motion={type:'dive',t:46.62,side:1};
    // Around the Spanish box: six passes, back to Laporte.
    carry(0,'A14'); carry(.96,'A14'); carry(1.8,'A16');
    carry(3.32,'A16'); carry(4.84,'A8');
    carry(6.18,'A8'); ball(7.2,23.6,9.6); carry(8.16,'A12');
    carry(12.16,'A12',.5); carry(12.92,'A16');
    carry(13.38,'A16'); carry(14.08,'A12');
    carry(14.18,'A12'); carry(15.52,'A14');
    // Laporte breaks the press, Olmo carries, Baena, Rodri.
    carry(19.04,'A14'); carry(20.84,'A10');
    carry(25.4,'A10',.4); carry(26.72,'A15');
    carry(30.52,'A15'); carry(31.64,'A16');
    // Rodri's ball into the box, headed away by Digne, picked up by Fabián.
    carry(32.48,'A16',1.9); ball(34.08,95.3,24.2,1.8,3.8); ball(35.8,75.6,33.4,.9); carry(36.08,'A8');
    // The switch to Porro, his one-two with Olmo and the finish.
    carry(38.4,'A8'); carry(40.28,'A12');
    carry(43.26,'A12',.3); ball(44.16,85.75,29.55,.05,.55); ball(44.88,87.75,25.35,0,.15);
    ball(45.8,90.5,25.1); ball(46.56,94.1,26.75,.02);
    ball(46.96,105.1,33.95,.2); ball(47.04,106.6,34.6,.16); ball(47.5,106.1,33.4); ball(49,105.8,32.8);
    mark(.96,'Laporte joue en arrière sur Rodri'); mark(3.32,'Rodri pour Fabián'); mark(6.18,'Fabián pour Porro');
    mark(12.16,'Porro s’en sort et rend à Rodri'); mark(13.38,'Rodri retrouve Porro'); mark(14.18,'Porro rejoue sur Laporte');
    mark(19.04,'Laporte casse la pression : Olmo'); mark(25.4,'Olmo écarte sur Baena'); mark(30.52,'Baena revient vers Rodri');
    mark(32.48,'Rodri dans la surface'); mark(34.08,'Digne repousse de la tête'); mark(36.08,'Fabián récupère');
    mark(38.4,'Renversement vers Porro'); mark(43.26,'Porro trouve Olmo'); mark(44.16,'Remise en une touche');
    mark(46.56,'Frappe de Porro'); mark(46.96,'But du 0–2');
    pauseAt(14.6,'Six passes devant sa surface, retour à Laporte.',focus('A14'));
    pauseAt(19.5,'La passe qui efface cinq Français.',{type:'arrow',from:[35.5,45.5],to:[51.5,46.5],curve:0});
    pauseAt(43.3,'Observe Porro juste après sa passe.',{type:'arrow',style:'run',from:[77.5,15.5],to:[90.5,24.5],curve:-.09});
    slow(43.6,46.96,.55);
  } else throw new Error('Action inconnue');
  return P;
}
