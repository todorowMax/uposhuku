// lib/map/cluster-faces.ts
//
// Склад групи на карті одним рядком. Його складає сама кластеризація MapLibre (clusterProperties), а картинка групи
// читає назад, тож у групі видно саме тих, хто в ній є. Кожна людина — рівень розміщення (один знак) і номер портрета
// (lib/map/portrait.ts) трьома шістнадцятковими знаками: двох бракує, щойно за сеанс набралось понад 255 фото.

const PORTRAIT_DIGITS = 3;
const PERSON_LENGTH = 1 + PORTRAIT_DIGITS;
/** Скільки різних облич малює картинка групи. */
const SHOWN_FACES = 5;

export const personFace = (tier: number, portrait: number) => `${tier}${portrait.toString(16).padStart(PORTRAIT_DIGITS, "0")}`;

/** Обличчя для картинки групи: спершу вищий рівень розміщення, без повторів. */
export const clusterFaces = (faces: string) => {
  const people: { tier: number; portrait: number }[] = [];
  for (let index = 0; index + PERSON_LENGTH <= faces.length; index += PERSON_LENGTH) {
    people.push({ tier: Number(faces[index]), portrait: parseInt(faces.slice(index + 1, index + PERSON_LENGTH), 16) });
  }
  const unique = [...new Set(people.sort((a, b) => b.tier - a.tier).map((person) => person.portrait))];
  return { count: people.length, portraits: unique.slice(0, SHOWN_FACES) };
};

/** Імʼя картинки групи в MapLibre: `cluster-<обличчя>-<кількість запитів>`. */
export const CLUSTER_IMAGE_ID = new RegExp(`^cluster-((?:[1-6][0-9a-f]{${PORTRAIT_DIGITS}})*)-(\\d+)$`);
