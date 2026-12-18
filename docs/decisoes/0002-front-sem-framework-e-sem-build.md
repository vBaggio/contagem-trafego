# 0002. Front-end sem framework e sem build

Status: aceita · Data: 2026-12-17

## Contexto

O programa tem três páginas (visão geral, projeto, contagem). A distribuição é uma pasta que se copia e roda no Windows, sem instalação, e quem mantém o código pode não conhecer o ecossistema de front-end. Um passo de build (npm, empacotador, transpilador) seria mais uma coisa a falhar na máquina de quem só quer contar veículos. Também queremos reaproveitar no navegador as regras puras do servidor (`src/domain`).

## Decisão

Escrever o front em JavaScript puro, com módulos ES carregados direto pelo navegador, sem framework, sem empacotador e sem transpilação. Cada página é uma pasta de módulos pequenos (`public/js/pages/<pagina>/`), com componentes e utilitários em `public/js/components` e `public/js/lib`. Os cálculos que não dependem do DOM ficam em arquivos próprios para serem testados com `node:test`. O servidor serve `public/` e `src/domain` (em `/domain`) como arquivos estáticos.

## Consequências

- O que está no repositório é o que roda: não há `dist/`, nem etapa de build, nem dependências de front para atualizar.
- As regras compartilhadas (`src/domain`) são importadas pelos dois lados, o que obriga esses arquivos a não usar APIs do Node.
- A interface é montada à mão (manipulação do DOM e _template strings_), com mais código repetitivo do que um framework pediria e sem reatividade pronta.
- Os tipos do front são checados só por JSDoc; não há JSX nem componentes tipados.
- O programa exige um navegador atual (Chrome ou Edge).

## Alternativas consideradas

- **React/Vue/Svelte com Vite**: melhor ergonomia para interfaces grandes, mas traz build, `node_modules` de front e uma curva a mais para quem for manter.
- **HTMX ou renderização no servidor**: reduz o JavaScript, porém a tela de contagem (player, teclado, fila de envio com reenvio) é muito interativa e funciona no navegador mesmo com falhas de rede.
- **TypeScript no front**: exigiria compilação; o JSDoc com `tsc --checkJs` dá boa parte do benefício sem build.
