# Ligas internacionais no FootBR

Em **Novo jogo → Selecionar Ligas**, escolha os campeonatos jogáveis e avance para a escolha do clube. A carreira guarda a seleção no save. Os clubes das demais ligas ficam disponíveis para negociações e para o mercado de jovens. Seus elencos envelhecem, se desenvolvem e se renovam entre temporadas. A simulação de segundo plano atualiza as finanças com uma estimativa operacional e dispensa a geração de partidas e estatísticas individuais.

| País | Campeonatos | Clubes por liga | Formato inicial |
| --- | --- | ---: | --- |
| Brasil | Série A, B e C | 20 | Ida e volta |
| Inglaterra | Premier League | 20 | Ida e volta |
| Espanha | La Liga | 20 | Ida e volta |
| Itália | Serie A | 20 | Ida e volta |
| Alemanha | Bundesliga | 18 | Ida e volta |
| França | Ligue 1 | 18 | Ida e volta |
| Portugal | Primeira Liga | 18 | Ida e volta |
| Argentina | Primera División | 28 | Turno único |

O catálogo configura participantes, desempates, perfil econômico, janelas e datas. Os regulamentos são versões próprias do FootBR. As ligas europeias começam no segundo semestre e terminam no ano seguinte. Brasil e Argentina jogam no mesmo ano civil. A carreira tem um relógio comum e os campeonatos encerram suas edições em datas diferentes. A renovação de contratos, o envelhecimento e a publicação dos próximos calendários ocorrem juntos ao iniciar o ciclo mundial seguinte. O calendário permite consultar jogos e resultados por competição, país, clube e temporada. O arquivo de edições anteriores guarda os placares.

O Brasil mantém os estaduais e a Copa dos Horizontes. O acesso ocorre entre divisões brasileiras vizinhas que estejam ativas. A partir do segundo ciclo, as copas sul-americanas utilizam a classificação brasileira e argentina quando os dois países estão ativos, além dos convidados fictícios do formato existente. Cada edição registra campeão, prêmios individuais, melhor técnico e seleção do campeonato. As partidas da IA usam o mesmo motor esportivo com placares, eventos essenciais, minutos e estatísticas de goleiro, sem narração lance a lance.

O Mercado usa uma moeda interna em reais. País, força da liga, reputação, minutos esperados e fase da carreira influenciam salários. O clube comprador precisa respeitar a janela e preservar sua reserva de folha. **Minha Carreira → Mercado de Técnicos** exibe propostas de ligas ativas e aplica as regras de reputação, integridade e suspensão em todos os países.

## Dados e compatibilidade

Os clubes internacionais iniciais são fictícios. `createInternationalCareer` também aceita um catálogo normalizado que associa clubes e elencos a IDs de competição. O catálogo reaproveita a validação dos vínculos de jogadores e o modelo de identidade e licenças do importador existente. A interface de importação continua disponível pelo fluxo brasileiro já existente. Um importador internacional de Excel ou CSV pode fornecer esse mesmo catálogo.

O save internacional usa a versão 3. As classificações e os jogos futuros são reconstruídos ao carregar. Saves antigos das versões 1 e 2 continuam usando seus calendários e elencos brasileiros. O navegador usa IndexedDB para slots internacionais grandes. A partida em andamento salva minuto, escalações e decisões separadamente da carreira comprimida. Permanecem disponíveis a exportação JSON, o save automático e três slots manuais.

## Desempenho

Com o servidor de desenvolvimento aberto, execute `node scripts/bench-international.mjs`. O script usa Edge em segundo plano. As variáveis `FOOTBR_BENCH_BROWSER` e `FOOTBR_BENCH_URL` permitem escolher outro executável Chromium e a URL local. A medição usa a seed `2026`, uma rodada pelo fluxo do treinador, 28 dias de calendário e uma edição inteira. O tempo de carregamento cobre descompressão e validação. O tempo do Mercado vai da navegação à conclusão da renderização. A memória registra o heap JavaScript do cenário após a renderização, com os dados do benchmark ainda em memória.

Medição local em Windows com Node.js 26.13.1 e Edge em perfil temporário. Os quatro slots gravaram e recuperaram a edição inteira em cada cenário.

| Cenário | Jogos de liga | Rodada | 28 dias | Edição | Heap | JSON / slot comprimido | Carregar | Abrir Mercado |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| A · Brasil | 1.140 | 65 ms | 430 ms | 2,56 s | 118,5 MiB | 6,86 / 0,99 MiB | 253 ms | 41 ms |
| B · Brasil, Inglaterra, Espanha e Itália | 2.280 | 122 ms | 616 ms | 4,41 s | 141,8 MiB | 10,15 / 1,44 MiB | 360 ms | 15 ms |
| C · Todas as ligas | 3.576 | 166 ms | 939 ms | 6,67 s | 193,2 MiB | 13,92 / 1,96 MiB | 437 ms | 12 ms |

Os cenários foram executados em sequência. A primeira abertura do Mercado inclui o custo de aquecer a interface.

## Limitações desta versão

- As edições começam e terminam em datas próprias dentro de um ciclo mundial. O ciclo publica a edição seguinte de todas as ligas em conjunto.
- As primeiras divisões europeias têm os mesmos participantes na edição seguinte. Acessos europeus dependem da configuração de uma base de divisões inferiores.
- As copas europeias e fases de grupos ficam para uma etapa posterior. As copas sul-americanas usam eliminatórias.
- Excel e CSV internacionais ainda dependem de um adaptador para o catálogo normalizado. A expansão inicial usa clubes e atletas fictícios e o calendário do FootBR.
