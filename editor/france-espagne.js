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
    P.title='France – Espagne · Porro donne et file dans le dos des Bleus';
    P.duration=10.6; P.video.offset=381; P.score=[0,1];
    const times=[0,2.4,5,6.3,8.5,10.6];
    formation('home',times,[
      [16,102,33, 102,32.6, 101.8,32, 101,31.8, 98.4,31.9, 98.1,32],
      [5,82,50, 82,48, 82,45, 83,44, 88,42, 90,41],
      [26,88,41, 89,40, 89,39, 88,37.5, 96,35.8, 103,35],
      [4,87,33, 88,32, 88,31, 87.6,31.3, 92,31, 95,31],
      [3,86,16, 86,14, 86,12, 86,12, 87,13, 87,14],
      [8,81,39, 82,39, 83,37, 83.8,36, 87,34, 89,33],
      [6,74,25, 74,22, 77.3,18.5, 81,22.5, 83,25, 83,27],
      [11,70,48, 70,45, 71,42, 72,40, 75,38, 76,36],
      [20,80,19, 80,16, 81,17, 81.5,19, 83.8,22, 84,23],
      [7,67,31, 66,30, 65,31, 65,32, 66,32, 67,33],
      [10,58,43, 58,41, 59,40, 59,40, 60,39, 61,38],
    ]);
    formation('away',times,[
      [23,23,34, 24,34, 24,34, 25,34, 25,34, 25,34],
      [14,54,46, 55,46, 55,45, 56,45, 57,44, 58,43],
      [22,56,22, 56,21, 57,21, 57,21, 58,21, 58,21],
      [24,67,57, 68,56, 69,55, 70,54, 71,52, 72,51],
      [16,66,33, 67,32, 68,31, 68,31, 69,31, 70,32],
      [8,71.5,24, 71,22, 73,18, 74,18, 76,20, 78,21],
      [15,85,41, 85,41, 85,40, 86,39, 92,39, 98,39],
      [19,86,8, 86,9, 84,10, 84,10, 85,10, 86,10],
      [21,84,26, 85,25, 84,24, 82.4,26.8, 84.5,29, 86,31],
      [10,85,34, 85,33, 85.5,31.8, 86.4,30.5, 87.4,30.5, 87.8,30.7],
      [12,78,10, 77,12, 78.9,18, 83,23, 95.1,29, 100,28.6],
    ]);
    key('A8',.72,72.6,23.1); key('A12',3.6,76.8,13.7);
    key('A12',5.64,80.34,20.46); key('A12',7.6,90.22,26.8);
    key('A10',6.82,86.96,30.45); key('A10',7.28,87.36,30.5);
    key('H4',6.82,88.4,31.1); key('H16',9.15,97.9,31.7);
    ids.A10.motion={type:'fall',t:6.34,touch:{t:6.26,side:-1}};
    ids.A12.motion={touch:{t:8.52,side:1}};
    carry(0,'A8'); carry(.72,'A8',.08); carry(2.4,'A12'); carry(5.64,'A12',.06);
    ball(6.26,86.78,30.14,.04,.32); ball(7.63,90.91,27.08,.04,.07);
    carry(8.15,'A12'); ball(8.52,95.74,29.24,.02,.19);
    ball(9.04,105.15,36.26,.56); ball(9.13,106.64,36.74,.47);
    ball(9.43,106,36.12,0,.24); ball(9.92,105.55,35.6,0,.08); ball(10.6,105.28,35.4);
    mark(.72,'Renversement côté droit'); mark(2.4,'Porro temporise'); mark(5.64,'Porro trouve Olmo');
    mark(6.26,'Remise en une touche'); mark(7.63,'Porro dans la surface'); mark(8.52,'Frappe croisée'); mark(9.04,'But du 0–2');
    pauseAt(3.65,'Yamal reste large. Où est Digne ?',focus('A19'));
    pauseAt(5.64,'Observe Porro juste après sa passe.',{type:'arrow',style:'run',from:[80.4,20.5],to:[91,27],curve:-.09});
    pauseAt(6.75,'La remise élimine les deux milieux.',{type:'zone',center:[91,27],radius:3.3,color:'#ffda56'});
    slow(5.76,8.9,.55);
  } else throw new Error('Action inconnue');
  return P;
}
