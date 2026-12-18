# 0004. Leitura de MP4/MOV sem ffprobe

Status: aceita · Data: 2026-12-17

## Contexto

Para cada vídeo o programa precisa de duração, codec, resolução e horário de criação gravado no arquivo. A primeira versão usava o `ffprobe.exe`, que acompanhava a versão portátil e pesava 222 MB. Era o maior arquivo da distribuição, e a ideia é entregar o programa a pessoas pouco técnicas, em uma pasta compactada (zip).

## Decisão

Ler esses dados direto do arquivo, em `src/lib/mp4.js`. Um MP4/MOV é uma árvore de átomos (tamanho + tipo + conteúdo); os dados necessários estão no átomo `moov` (`mvhd`, e por trilha `hdlr`, `mdhd`, `stsd`). A leitura percorre só os cabeçalhos, pula as tabelas grandes e o vídeo em si, e funciona com `moov` no fim de arquivos de vários GB e com átomos de 64 bits. Datas fora de 2000–2100 são tratadas como lixo (relógio da câmera zerado). O horário segue o mesmo critério do FFmpeg.

## Consequências

- A distribuição perde 222 MB e uma dependência binária de terceiros; a leitura roda em qualquer sistema com Node.
- Os testes geram arquivos MP4 sintéticos (`test/helpers/mp4.js`), então não dependem de arquivos reais nem de ferramentas externas.
- O programa só entende o que foi implementado: MP4/MOV com `moov` legível e os codecs mapeados em `CODECS` (H.264, HEVC, AV1, VP9, MPEG-4, ProRes). Outro contêiner ou codec novo não é lido, e o programa avisa que não conseguiu ler os dados.
- Manter o leitor é responsabilidade do projeto, em vez de herdar a cobertura de formatos do FFmpeg.

## Alternativas consideradas

- **Manter o ffprobe na pasta `runtime`**: cobre qualquer formato, ao custo do tamanho e de uma dependência binária a atualizar.
- **Exigir que a pessoa instale o FFmpeg**: contraria o objetivo de não instalar nada.
- **Ler pelo navegador (elemento `video`)**: dá a duração, mas não o horário de criação nem funciona sem abrir cada vídeo.
