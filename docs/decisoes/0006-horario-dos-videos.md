# 0006. Horário dos vídeos

Status: aceita · Data: 2026-12-17

## Contexto

Os vídeos de um mesmo levantamento vêm de câmeras diferentes, e o programa os alinha pelo **horário de relógio** para impedir contagem em dobro entre vídeos que se sobrepõem. Isso exige saber quando cada vídeo começou, e as fontes de horário se comportam de forma diferente:

- **Drones DJI** gravam no arquivo a **hora local**, mas marcada como se fosse UTC.
- **Celulares Samsung** gravam no arquivo o horário do **fim** da gravação (em UTC), e o **nome do arquivo** traz o início em hora local (por exemplo `20261016_163831.mp4`: início às 16:38:31).
- Alguns arquivos têm o relógio da câmera zerado (datas absurdas) ou nenhuma informação.

O projeto tem um fuso (padrão UTC−3) para converter o horário gravado quando ele está de fato em UTC.

## Decisão

O início de cada vídeo é decidido nesta ordem de prioridade (`inicioVideo`, em `src/domain/faixas.js`):

1. **Ajuste à mão**, feito pela pessoa (por exemplo, para alinhar câmeras).
2. **Data e hora no nome do arquivo**, reconhecidas por um padrão `AAAAMMDD[_-]HHMMSS`, tratadas como hora local.
3. **Horário gravado no arquivo**, convertido pelo fuso do projeto só quando está em UTC de fato.

Se há nome e horário gravado, o programa compara os dois (também descontando a duração, para o caso do horário do fim) e deduz se o horário do arquivo está em UTC ou já em hora local. Essa marca (`meta_utc`) pode ser corrigida por vídeo ou para o projeto todo. Horários fora de 2000–2100 são ignorados. Sem nenhuma fonte, o vídeo fica "sem horário" até alguém ajustar à mão. A interface mostra de onde veio o horário de cada vídeo.

## Consequências

- Celulares, onde o nome é confiável e o horário do arquivo pode ser o do fim, acertam sem intervenção.
- Drones DJI, que não têm hora no nome, dependem da regra de "hora local marcada como UTC" e, quando o programa se engana, de um ajuste manual.
- O nome do arquivo passa a ser dado de entrada: renomear vídeos pode mudar o horário. A versão portátil pede para não renomear os arquivos.
- As regras são sobre marcas de câmeras observadas em campo; um modelo novo pode se comportar de outro jeito, e o ajuste manual é a saída.

## Alternativas consideradas

- **Confiar sempre no horário gravado no arquivo**: erra a hora dos drones DJI e deslocaria o início dos celulares Samsung pela duração do vídeo.
- **Pedir sempre o horário à pessoa**: correto, mas trabalhoso com muitos vídeos e sujeito a erro de digitação.
- **Usar a data de modificação do arquivo no disco**: muda ao copiar o arquivo e não representa o momento da gravação.
