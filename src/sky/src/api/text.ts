// Texts the api layer gives to the game when the service itself did not give one. Russian, as all the
// atlas shows (constitution, article 15).

export const API_TEXT = {
  offline: 'нет связи с атласом',
  serviceError: 'атлас ответил ошибкой',
  malformed: 'атлас ответил непонятно',
} as const;
