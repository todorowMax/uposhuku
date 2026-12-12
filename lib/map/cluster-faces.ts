// MapLibre поєднує рядки облич через concat. Роздільники дають змогу зберігати
// будь-який номер портрета та місце в порядку розміщення.
const SHOWN_FACES = 5;

export const personFace = (rank: number, portrait: number) => `${rank}:${portrait};`;

export const clusterFaces = (faces: string) => {
  const people = faces.split(";").filter(Boolean).map((face) => {
    const [rank, portrait] = face.split(":").map(Number);
    return { rank, portrait };
  });
  people.sort((a, b) => b.rank - a.rank);
  const unique = [...new Set(people.map(({ portrait }) => portrait))];
  return { count: people.length, portraits: unique.slice(0, SHOWN_FACES) };
};

export const CLUSTER_IMAGE_ID = /^cluster-((?:\d+:\d+;)*)-(\d+)$/;
