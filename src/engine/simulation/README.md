# Motor de partida

`simulateMatch(home, away, seed)` recebe dois `MatchTeam`: os campos de `Team`
mais `lineup` (`starterIds`, `substituteIds`, `tactic`). São exigidos 11 titulares,
um goleiro, IDs sem repetição e formação com 10 jogadores de linha. Titulares e
reservas precisam estar no elenco e sem lesão prévia. Cada time tem ID distinto.

Retorna um `MatchResult` finalizado, com placar, escalações iniciais, eventos em
ordem de minuto e estatísticas. Não altera os times recebidos. Expulsões e lesões
afetam o estado local da partida; a camada `league` aplica suas consequências ao
confirmar a rodada.

As forças usam atributos dos jogadores ativos, ponderados por posição, moral,
condição física, formação e marcação. A matriz direcional em
`models/positionCompatibility.ts` aplica uma vez o fator da função ocupada a
cada contribuição. A interface mostra força original multiplicada pelo mesmo
fator. A força e os atributos do atleta permanecem registrados na escala
original. A força dos setores leva em conta as vagas da formação atual.

Especialidades e suas contrapartidas estão em `models/personality.ts`. Líderes
reduzem a penalidade de moral sem acumular o efeito. O fôlego determina o
desgaste por minuto e a aplicação do desgaste ao confirmar a rodada.
Goleiros naturais usam o atributo de goleiro. Improvisados usam a força efetiva
e goleiros com habilidade muito baixa cedem mais gols nas finalizações no alvo.

O estilo ofensivo aumenta a chance de finalizar e a exposição a finalizações.
O defensivo reduz ambas. A reposição automática de lesões usa o reserva mais
adequado à função, até cinco substituições. Se o gol ficar vago, um jogador
de linha pode assumir a função. Um expulso deixa a equipe com uma vaga a menos.

Cada minuto tem uma posse e no máximo uma finalização. Escanteios são contados
como consequência de uma defesa ou chute bloqueado/desviado; não geram um lance
extra. O xG aproximado soma, por chute, a chance de acertar o alvo multiplicada
pela chance de superar o goleiro. Posse é a porcentagem dos 90 minutos de posse.

`commentary` é separado dos eventos disciplinares e gols. Cada chute sem gol gera uma defesa ou finalização para fora; xG de pelo menos 0,16 destaca uma chance clara. Três finalizações em dez minutos geram um relato de pressão. A narração não consome sorteios adicionais.

Todos os parâmetros de balanceamento estão em `config.ts`. Um quarto argumento
opcional permite passar outra configuração sem alterar a configuração global.
`progress.engineVersion` preserva as regras do motor ao reproduzir partidas antigas.
Uma decisão explícita de escalação durante a partida aplica a matriz dali em
diante ao clube do usuário. Partidas novas começam com a matriz ativa.

## Partidas acompanhadas

`startMatch` cria uma sessão; `stepMatch` avança um minuto; `matchSnapshot` lê
placar e estatísticas atuais; `finishMatch` conclui os minutos restantes.
`changeMatchStyle` altera a postura e `substitutePlayer` troca um jogador ativo
por um reserva elegível, dentro do limite de cinco substituições.
`moveMatchPlayer` rearranja quem está em campo e `changeMatchFormation`
redistribui esses mesmos jogadores. A retomada reaplica os comandos nos minutos
registrados pelo save.
Todos retornam novos estados, sem alterar a entrada. `simulateMatch` usa o mesmo
motor incremental até o final, preservando os sorteios da simulação em lote.

A sessão guarda o estado do RNG. Decisões não sorteiam novamente o passado.
Escalações no resultado representam o início da partida; o histórico de eventos
registra as substituições para calcular corretamente a minutagem.

`npm run sim-match -- 42` executa a demonstração com seed 42 (padrão: 2026).
`npm test -- --reporter=verbose --silent=false` mostra as tabelas das baterias
de 1.000 partidas. A bateria de +15 usa elencos equivalentes, adiciona 15 pontos
aos atributos e alterna o mando; a de iguais mantém o mandante fixo.
