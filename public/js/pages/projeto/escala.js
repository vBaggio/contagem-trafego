// Escala de horário das linhas do tempo (função pura).

const PASSOS_DO_EIXO = [60000, 300000, 600000, 900000, 1800000, 3600000];

// Menor intervalo entre marcas do eixo (ms) que deixa no máximo `maxMarcas` marcas
export const passoDoEixo = (duracao, maxMarcas) =>
  PASSOS_DO_EIXO.find(passo => duracao / passo <= maxMarcas) || 3600000;
