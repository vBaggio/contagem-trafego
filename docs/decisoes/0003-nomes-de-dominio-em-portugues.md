# 0003. Nomes de domínio em português

Status: aceita · Data: 2026-12-17

## Contexto

O programa foi feito para a engenharia de tráfego no Brasil, e as pessoas que o usam e mantêm falam em movimento, aproximação, faixa de horário, trecho, cobertura e sessão de contagem. A infraestrutura (Express, SQLite, Zod, repositórios, middlewares) tem vocabulário técnico em inglês. Misturar tudo numa língua só deixaria um dos lados estranho; traduzir o domínio criaria um segundo vocabulário, diferente do que a equipe usa.

## Decisão

- **Nomes técnicos em inglês**: `createApp`, `SqliteRepository`, `AppError`, `runMigrations`, `readMp4Metadata`.
- **Nomes do domínio em português**, iguais no banco, na API e na interface: tabelas `sessoes`, `coberturas`, `movimentos`; rotas `/api/sessoes`; funções `montarFaixas`, `juntar`, `periodoContagem`; arquivos `faixas.js`, `substituicao.js`.
- Textos de interface, erros e comentários em português do Brasil, sem acentos nos identificadores.

Exemplos de cada lado estão em [convenções](../convencoes.md#nomenclatura).

## Consequências

- Quem lê o código, o banco ou a API encontra a mesma palavra que usaria numa conversa sobre o levantamento. Isso ajuda na revisão com a pessoa de engenharia.
- O código fica bilíngue por construção, com uma regra simples para decidir: é conceito de tráfego ou é infraestrutura?
- Colaboradores que não leem português têm mais dificuldade com os termos do domínio. Os comentários e o README explicam os conceitos.
- Há casos de fronteira (por exemplo, `ocupacao`, `presenca`) e a regra resolve pelo significado: se existe na linguagem do levantamento, é português.

## Alternativas consideradas

- **Tudo em inglês**: padrão da indústria, mas exigiria traduzir termos como "faixa" e "cobertura" para algo que ninguém do domínio usa.
- **Tudo em português**: coerente, mas as bibliotecas e a linguagem já são em inglês, e `SessoesRepositorio.executar()` soaria artificial.
