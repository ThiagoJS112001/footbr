# Catálogo local do FootBR 2027

O pacote inclui 11 ligas com 302 clubes e 7.550 atletas fictícios. **Novo jogo** abre a seleção das ligas com as quatro divisões brasileiras ativas por padrão. A pirâmide começa com 160 clubes nacionais em 2027 e chega a 164 em 2028 com a expansão da Série C. A base provisória gera 54 clubes adicionais elegíveis para a Série D em edições futuras.

## Arquivos distribuídos

- `src/data/editions/footbr-2027/manifest.json` identifica a edição, versão, procedência, licença, data de referência, seed de inicialização e contagens.
- `src/data/editions/footbr-2027/catalog.json` guarda as ligas e elencos normalizados. O pacote carrega esse arquivo ao criar uma carreira local.
- `public/escudos/footbr-2027/` e `public/fotos/footbr-2027/` são os caminhos para as imagens locais em PNG, WebP ou JPG. Use `displayUrl` com o caminho a partir de `/` e preencha a informação de licença.

O corte provisório é **1º de março de 2027**. A idade inicial usa essa referência. A carreira começa em janeiro de 2027 com todos os campeonatos por disputar e datas independentes para cada competição. A seed da edição controla os parâmetros iniciais. A seed de cada carreira controla sua evolução posterior. O JSON v4 registra a versão da pirâmide e os resultados das rodadas encerradas. Ao carregar, o motor reconstrói grupos, rodadas pendentes e chaveamentos. Saves v1 a v3 e saves v4 com `pyramidVersion: 1` mantêm seus formatos. Novas carreiras usam `pyramidVersion: 2`.

## Regulamentos e vagas

- A Série A tem 20 clubes, 38 rodadas, 380 jogos e quatro descensos. O desempate usa vitórias, saldo, gols marcados, confronto direto entre dois empatados, cartões e sorteio. A Classificação projeta vagas nas copas continentais do FootBR conforme o cálculo que preenche as copas. As listas por idade, os prazos de inscrição e o limite de clubes defendidos por atleta na mesma edição exigem controle de elegibilidade por competição e ficam para outra etapa. [Regulamento da Série A de 2027](https://stcbfsiteprdimgbrs.blob.core.windows.net/img-site/cdn/REC_Brasileiro_Serie_A_2027_bf53ea2cb5.pdf)
- A Série B tem 38 rodadas e quatro descensos. O líder dos pontos corridos é o campeão. Com a Série A ativa, os dois primeiros sobem diretamente e os vencedores dos playoffs entre 3º × 6º e 4º × 5º completam os quatro acessos. No empate agregado, prevalece a posição na fase regular, pela referência de 2026. [Regulamento da Série B de 2026](https://stcbfsiteprdimgbrs.blob.core.windows.net/img-site/cdn/REC_Brasileiro_Serie_B_2026_85d55b9f72.pdf#page=10)
- A Série C de 2027 tem 24 clubes e 23 rodadas na primeira fase. Oito avançam para os quadrangulares e dois caem. Os dois melhores de cada quadrangular sobem. Os líderes decidem o título em ida e volta, com pênaltis em caso de empate agregado. Os critérios detalhados usam a referência da Série C de 2026. [Regulamento da Série C de 2026](https://stcbfsiteprdimgbrs.blob.core.windows.net/img-site/cdn/REC_Brasileiro_Serie_C_2026_f894bdfed3.pdf#page=9)
- A Série C de 2028 em diante tem dois grupos de 14 com turno e returno e seis descensos. A configuração provisória do FootBR forma os grupos geograficamente, classifica quatro de cada grupo para dois quadrangulares, promove os dois melhores de cada quadrangular e decide o título entre os líderes em ida e volta. Os três últimos de cada grupo inicial descem. A Classificação e o Calendário identificam essa configuração. [Anúncio da CBF para a Série C](https://www.cbf.com.br/futebol-brasileiro/noticias/campeonato-brasileiro/campeonato-brasileiro-serie-c/titulo-do-maringa-encerra-ultima-serie-c-com-20-clubes)
- A Série D segue a referência de 2026, com dez rodadas de grupos, cruzamentos regionais, mata-mata em ida e volta e 610 jogos no total. O mata-mata principal usa pênaltis em caso de empate no agregado. Nos dois playoffs de acesso, a melhor campanha resolve o empate. A regionalização usa a UF, a região e a distância aproximada entre capitais, com até três clubes por federação em cada grupo. [Regulamento da Série D de 2026](https://stcbfsiteprdimgbrs.blob.core.windows.net/img-site/cdn/REC_Brasileiro_Serie_D_2026_2def4ff8f2.pdf)

As ligas brasileiras usam as janelas publicadas para 2027. O jogo reserva datas para as copas existentes e deixa pelo menos três dias entre partidas do mesmo clube do calendário brasileiro. [Calendário da CBF para 2027](https://www.cbf.com.br/futebol-brasileiro/noticias/campeonato-brasileiro/a/cbf-oficializa-calendario-do-futebol-profissional-masculino-de-2027)

A composição da Série D prioriza os rebaixados da C e os participantes da terceira fase da D que seguem elegíveis. O restante das vagas se distribui entre as federações e pelo ranking provisório de candidatos. O ranking combina reputação, pontos por jogo na Série D anterior, títulos nos estaduais fictícios disponíveis e uma variação determinística anual por ID de clube. As vagas podem ser preenchidas por clubes que disputaram a edição anterior ou que estavam fora do calendário nacional. O treinador pode permanecer em um clube sem vaga, acompanhar o calendário e negociar no mercado até a próxima qualificação, ou aceitar outro emprego.

O acesso e o descenso entre divisões funcionam quando ambas estão ativas. Se a troca entre C e D estiver desativada na passagem para 2028, os quatro clubes necessários à expansão da C vêm do conjunto regional pela reputação. Os clubes da Série D e os clubes fora das divisões nacionais têm receitas locais, patrocínios, folha e custos operacionais semanais. As receitas de jogo dependem das partidas efetivamente disputadas.

## Preparar e validar

```sh
npm run catalog -- generate
npm run catalog -- validate
npm run catalog -- prepare caminho/base-normalizada.json
```

`generate` recria o catálogo fictício a partir do manifesto provisório. `validate` verifica os arquivos distribuídos e materializa os elencos no motor. A compilação de produção também executa essa validação. `prepare` substitui os dois arquivos distribuídos após validar a entrada, que aceita duas estruturas.

- `edition` e `leagues`, com entradas `{ leagueId, year, clubs }`. Aplique esse formato a JSON normalizado e aos dados já convertidos de CSV ou Excel.
- `edition`, `seasons` e `leagueIdsBySeasonId`, usando como `seasons` a resposta de `/api/catalog` obtida no ambiente de desenvolvimento. O mapa associa o ID de cada temporada no SQLite ao ID de competição no FootBR.

Os campos opcionais na raiz são `id`, `createdAt`, `simulation` e `assignments`. Para registros duplicados de origem, `assignments` indica o clube que deve conservar cada atleta no corte. Confirme também transferências ou empréstimos que não criem duplicidade na coleta. O validador verifica o vínculo final informado. O formato não importa contratos ou retornos de empréstimo reais. Antes de preparar, normalize as posições para `GK`, `CB`, `LB`, `RB`, `DM`, `CM`, `AM`, `LW`, `RW` ou `ST` e copie os recursos visuais autorizados para as pastas locais. Imagens podem ficar sem referência para usar o escudo ou a silhueta padrão.

Para balanceamento, defina `targetOverall` no clube, `initial.targetOverall` no jogador ou `initial.attributes` para congelar os oito atributos. Os atributos congelados têm prioridade e o motor calcula o overall pela posição. `initial.potential` é opcional e respeita a força inicial como mínimo.

Valide todas as vagas, de 18 a 60 jogadores por elenco, e a cobertura para o 4-4-2 inicial. Em elencos a partir de 35 jogadores, o clube já alcança o teto de contratações do mercado. A edição provisória começa sem agentes livres fictícios adicionais. O motor continua gerando jovens e outros atletas ao longo da carreira.

## Publicar a edição real

Feche a data, confira os 160 participantes nacionais e os elencos inscritos no corte, e preencha a UF e a região de cada clube brasileiro. Confira as licenças dos dados, escudos e retratos. Normalize os vínculos e as posições e classifique os elencos conferidos como `rosterKind: "current"`. Para empacotar clubes elegíveis fora das divisões nacionais, inclua em `leagues` uma entrada `BR-REGIONAL` com elencos e IDs próprios. A lista regional comporta de 4 a 160 clubes. `prepare` calcula `regionalClubCount` no manifesto e inclui os clubes regionais nos totais de clubes e jogadores. Atualize os critérios provisórios de vagas e classificação conforme os regulamentos específicos.

Execute `prepare` e `validate` para empacotar a edição e marque o manifesto com `status: "official"` quando a base for conferida. O validador exige elencos confirmados para essa opção. Os comandos de preparação são internos. **Novo jogo** carrega os clubes, elencos e escudos empacotados offline.
