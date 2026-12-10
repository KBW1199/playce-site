// 모든 치수는 라이노 모델(20261201.3dm) 기준, 단위 mm. 부피(vol)는 펠트 쉘 솔리드 부피(L).
export const CELL = 0.6; // 그리드 한 칸 = 600mm (m 단위)

export const COLORS = [
  // logo: PLAYCE 로고 여섯 글자 색 (발표 덱 06 Brand Identity: P L A Y C E)
  // hex: 사이트에서 가구(3D·평면·색 버튼)에 쓰는 펠트 색 = 로고 색의 색상·밝기 그대로, 채도만 75% (OKLCH)
  { id: 'orange', name: '오렌지', hex: '#de815c', logo: '#F0743E' },
  { id: 'green', name: '그린', hex: '#b2d2a9', logo: '#AAD59E' },
  { id: 'blue', name: '블루', hex: '#a0b2cb', logo: '#9AB2D4' },
  { id: 'yellow', name: '옐로', hex: '#f4da7a', logo: '#FDD848' },
  { id: 'lilac', name: '라일락', hex: '#cbbed5', logo: '#CDBCDB' },
  { id: 'peach', name: '피치', hex: '#edc6b7', logo: '#F6C3AE' },
];

export const GROUPS = [
  { id: 'all', name: '전체' },
  { id: 'pass', name: '지나가기' },
  { id: 'rest', name: '기대고 눕고 앉기' },
  { id: 'climb', name: '넘고 오르기' },
  { id: 'hide', name: '감싸고 숨기' },
];

// family가 같은 모듈은 한 모양의 크기 차이: 목록에는 하나로 두고 안에서 크기(S·M·L)를 고른다.
export const MODULES = [
  { id: 'm01', no: 1, name: '서서 지나기', group: 'pass', L: 1800, W: 600, H: 900, ribs: 0, vol: 56.9, color: 'green',
    desc: '허리를 펴고 걸어서 빠져나가는 높은 아치.' },
  { id: 'm02', no: 2, name: '기어 지나기', group: 'pass', L: 1800, W: 600, H: 530, ribs: 0, vol: 44.5, color: 'lilac',
    desc: '무릎으로 기어서 통과하는 낮은 아치.' },
  { id: 'm03', no: 3, name: '기대기', group: 'rest', L: 2400, W: 600, H: 561, ribs: 4, vol: 65.9, color: 'blue',
    desc: '완만한 언덕에 등을 기대고 쉬는 자리.' },
  { id: 'm04', no: 4, name: '눕기', group: 'rest', L: 2400, W: 600, H: 200, ribs: 4, vol: 54.9, color: 'yellow',
    desc: '낮고 넓은 단 위에 엎드리거나 눕는 자리.' },
  { id: 'm05', no: 5, name: '앉기', group: 'rest', L: 2400, W: 600, H: 400, ribs: 4, vol: 71.6, color: 'orange',
    desc: '높이 400의 단에 걸터앉는 자리.' },
  { id: 'm06', no: 6, name: '넘어가기', group: 'climb', L: 2400, W: 600, H: 388, ribs: 4, vol: 58.6, color: 'blue',
    desc: '걸어서 넘어가는 낮은 둔덕.' },
  { id: 'm07', no: 7, name: '오르내리기', group: 'climb', L: 2400, W: 600, H: 285, ribs: 4, vol: 55.4, color: 'yellow',
    desc: '한 단씩 오르고 내려오는 계단.' },
  { id: 'm08', no: 8, name: '타고 넘기', group: 'climb', L: 1800, W: 600, H: 400, ribs: 2, vol: 46.7, color: 'peach',
    desc: '둥근 볼트를 올라타서 넘어가기.' },
  { id: 'm09', no: 9, name: '감싸기', group: 'hide', L: 2400, W: 600, H: 400, ribs: 4, vol: 68.1, color: 'green',
    desc: '솟은 양쪽 사이에 몸을 쏙 맞추는 자리.' },
  { id: 'm10', no: 10, name: '숨기 L', family: '숨기', size: 'L', group: 'hide', L: 1800, W: 600, H: 900, ribs: 0, vol: 66.7, color: 'lilac',
    desc: '서서 들어가 숨는 가장 큰 굴.' },
  { id: 'm11', no: 11, name: '숨기 M', family: '숨기', size: 'M', group: 'hide', L: 1800, W: 600, H: 715, ribs: 0, vol: 58.3, color: 'orange',
    desc: '쪼그려 들어가는 중간 크기 굴.' },
  { id: 'm12', no: 12, name: '숨기 S', family: '숨기', size: 'S', group: 'hide', L: 1800, W: 600, H: 530, ribs: 0, vol: 49.5, color: 'green',
    desc: '기어서 들어가는 작은 굴.' },
  { id: 'm13', no: 13, name: '기대앉기', group: 'rest', L: 1800, W: 600, H: 600, ribs: 2, vol: 54.8, color: 'yellow',
    desc: '등받이에 기대어 앉는 의자.' },
  { id: 'm14', no: 14, name: '붙잡고 오르기', group: 'climb', L: 2400, W: 600, H: 561, ribs: 4, vol: 74.2, color: 'blue',
    desc: '손잡이 홈을 붙잡고 경사를 오르기.' },
];

// 나비키: 142 × 170 × 30 mm
export const KEY = { L: 142, W: 170, H: 30 };

// 방에 두는 것은 침대 하나와 문 열림 반경뿐 (다른 가구는 넣지 않는다), mm
export const FURNITURE = [
  { id: 'bed', name: '침대 (싱글)', w: 1000, d: 2000, h: 450 },
  { id: 'door', name: '문 열림 반경', w: 900, d: 900, h: 0 },
];
// 사람 스케일 피규어: 성인과 아이를 함께 둔다 (어깨너비 × 몸 두께 × 키)
export const KID = { id: 'kid', name: '아이 (약 105cm)', w: 300, d: 200, h: 1050 };
export const ADULT = { id: 'adult', name: '성인 (약 170cm)', w: 460, d: 260, h: 1700 };

/* 공간 치수 근거
   - 아파트 자녀방: 한국주거학회논문집 19(6), 2008, 윤재신 외 「아파트 전형적 평면의 실 크기와 치수 특성」,
     2000~2007년 수도권 아파트 120개 평면의 방1(큰 자녀방) 평균. 표 4 B그룹(전용 60~65㎡, 20평대): 폭 2,600~2,900 × 깊이 2,960~2,990.
     표 3 A그룹(전용 85㎡, 30평대): 폭 3,220 × 깊이 3,200~3,300. 40평대는 조사 밖이라 30평대보다 한 단계(약 300mm) 넓힌 예시.
   - 어린이집 보육실: 영유아보육법 시행규칙 별표 1, 영유아 1인당 2.64㎡ 이상. 반 정원은 별표 2 교사 1인당 만 2세 7명, 만 3세 15명. */
export const ROOMS = [
  { id: 'apt20', name: '20평대 아이방', group: 'home', w: 2.8, d: 3.0, note: '전용 59㎡ 아파트 큰 자녀방 평균' },
  { id: 'apt30', name: '30평대 아이방', group: 'home', w: 3.2, d: 3.3, note: '전용 84㎡ 아파트 큰 자녀방 평균' },
  { id: 'apt40', name: '40평대 아이방', group: 'home', w: 3.5, d: 3.6, note: '전용 114㎡ 아파트 자녀방 예시' },
  { id: 'dcInfant', name: '어린이집 영아반', group: 'daycare', w: 3.6, d: 5.4, note: '만 2세 7명 × 2.64㎡ = 18.5㎡ 이상' },
  { id: 'dcKids', name: '어린이집 유아반', group: 'daycare', w: 6.0, d: 6.6, note: '만 3세 15명 × 2.64㎡ = 39.6㎡ 이상' },
];

// 대표 조합 TYPE 3가지 (칸 단위, r: 0=가로 1=세로)
export const COMBOS = [
  // 쓰임 규칙: 아치(서서·기어 지나기)는 띠를 가로질러 가운데 칸으로 지나가므로 그 양쪽 칸을 비운다(아치끼리 맞대면 한 굴).
  // 넘고 오르고 눕는 모듈은 띠를 따라 쓰므로 끝은 바닥이나 다른 띠의 끝에 닿는다. 앉고 눕는 모듈은 긴 옆 한쪽을 비운다.
  // 모든 모듈은 나비키로 한 덩어리가 되고, 막다른 곳이 없다.
  { id: 'void', name: '공간 비우기', desc: '높은 아치로 들어가 마당에서 앉고 눕고, 낮은 아치로 기어 나옵니다.', w: 5, d: 4, items: [
    { m: 'm01', gx: 0, gz: 0, r: 1, c: 'green' },
    { m: 'm05', gx: 1, gz: 0, r: 0, c: 'orange' },
    { m: 'm02', gx: 4, gz: 1, r: 1, c: 'lilac' },
    { m: 'm04', gx: 0, gz: 3, r: 0, c: 'yellow' },
  ] },
  { id: 'line', name: '한 줄로 이어붙이기', desc: '오르내리고, 서서 지나고, 타고 넘고, 기어 지나는 길을 한 줄로 잇습니다.', w: 9, d: 3, items: [
    { m: 'm07', gx: 0, gz: 0, r: 0, c: 'yellow' },
    { m: 'm01', gx: 4, gz: 0, r: 1, c: 'green' },
    { m: 'm08', gx: 5, gz: 2, r: 0, c: 'peach' },
    { m: 'm02', gx: 8, gz: 0, r: 1, c: 'lilac' },
  ] },
  { id: 'fill', name: '공간 채우기', desc: '아치 셋을 맞대어 가운데에 굴을 내고, 양옆은 타고 넘고 기대앉습니다.', w: 5, d: 3, items: [
    { m: 'm08', gx: 0, gz: 0, r: 1, c: 'peach' },
    { m: 'm01', gx: 1, gz: 0, r: 0, c: 'green' },
    { m: 'm02', gx: 1, gz: 1, r: 0, c: 'lilac' },
    { m: 'm01', gx: 1, gz: 2, r: 0, c: 'blue' },
    { m: 'm13', gx: 4, gz: 0, r: 1, c: 'yellow' },
  ] },
];

// 공간 예시: 아파트 아이방 세 평형과 어린이집 두 반. 모듈은 600 칸에 맞추고, 마주 본 홈에 나비키가 들어가게 붙였다.
// mods: [모듈, gx, gz, r, 색], furn: [가구, x, z, r] (r: 등판 방향 0=북 1=동 2=남 3=서, 문은 경첩 모서리).
// 방에는 침대와 문만 두고, 모듈은 벽을 따라 붙여 가운데 바닥을 비운다. 사람은 '사람' 버튼으로만 세운다.
export const SCENES = [
  { id: 'apt20', who: 'home', name: '20평대 아이방', room: 'apt20',
    mods: [['m02', 1, 2, 1, 'lilac'], ['m13', 0, 0, 1, 'yellow']],
    text: '침대를 한 칸이 안 되는 여유 쪽 벽에 붙이면 1800 폭이 통째로 남아, 문 앞에서 아치를 기어 지나 벽 쪽 의자에 기대앉습니다.',
    furn: [['bed', 2.3, 1.0, 0], ['door', 2.35, 2.55, 2]] },
  { id: 'apt30', who: 'home', name: '30평대 아이방', room: 'apt30',
    mods: [['m12', 3, 0, 1, 'green'], ['m03', 4, 0, 1, 'blue']],
    text: '침대 맞은편 벽에 굴과 언덕을 붙이면, 가운데 바닥이 그대로 놀이 길이 됩니다.',
    furn: [['bed', 0.5, 1.0, 0], ['door', 0.45, 2.85, 3]] },
  { id: 'apt40', who: 'home', name: '40평대 아이방', room: 'apt40',
    mods: [['m09', 4, 0, 1, 'green'], ['m13', 2, 4, 0, 'yellow']],
    text: '벽을 따라 감싸기와 기대앉기를 ㄱ자로 이어, 침대 앞 바닥을 넓게 비워 둡니다.',
    furn: [['bed', 0.5, 1.0, 0], ['door', 0.45, 3.15, 3]] },
  { id: 'dcInfant', who: 'daycare', name: '어린이집 영아반', room: 'dcInfant',
    mods: [['m04', 0, 1, 1, 'blue'], ['m07', 1, 4, 0, 'yellow'], ['m12', 5, 2, 1, 'green']],
    text: '세 면을 낮은 모듈로 둘러 기어 들어가 노는 구석을 만들고, 교사 쪽 가운데는 비워 둡니다.',
    furn: [['door', 0.45, 4.95, 3]] },
  { id: 'dcKids', who: 'daycare', name: '어린이집 유아반', room: 'dcKids', combo: 'void', at: [2, 3],
    text: '가장자리를 둘러 가운데를 비우면, 교사가 한눈에 살피는 놀이 마당이 생깁니다.',
    furn: [['door', 0.45, 6.15, 3]] },
];
