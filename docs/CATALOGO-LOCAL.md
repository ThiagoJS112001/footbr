# Catálogo local do FootBR 2027

O pacote atual inclui uma edição provisória com dez ligas, 202 clubes e 5.050 atletas fictícios. No menu, **Experimentar catálogo local** abre a seleção das ligas. **Novo jogo** inicia a carreira fictícia tradicional enquanto a edição estiver marcada como provisória. Para ocultar o experimento em uma compilação, defina `VITE_FOOTBR_EXPERIMENTAL_CATALOG=false`.

## Arquivos distribuídos

- `src/data/editions/footbr-2027/manifest.json` identifica a edição, versão, procedência, licença, data de referência, seed de inicialização e contagens.
- `src/data/editions/footbr-2027/catalog.json` guarda as ligas e elencos normalizados. O pacote carrega esse arquivo ao criar uma carreira local.
- `public/escudos/footbr-2027/` e `public/fotos/footbr-2027/` são os caminhos para as imagens locais em PNG, WebP ou JPG. Use `displayUrl` com o caminho a partir de `/` e preencha a informação de licença.

O corte provisório é **1º de março de 2027**. A idade inicial usa essa referência. O calendário da simulação continua partindo do ciclo internacional já adotado pelo motor, com competições novas. A seed da edição controla os parâmetros iniciais. A seed de cada carreira controla sua evolução posterior. Os saves guardam a origem e seus estados completos.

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

Feche a data, confira os elencos e inscrições na data de corte, valide a procedência dos dados e das imagens, defina a força inicial e rode `prepare` e `validate`. Classifique os elencos conferidos no corte como `rosterKind: "current"`. O manifesto com `status: "official"` torna essa edição a opção de **Novo jogo**. O validador bloqueia clubes de demonstração e listas históricas de participantes em uma edição oficial. Os comandos de preparação são internos. O jogo distribuído abre a base empacotada e seus escudos offline, e o Electron só abre o SQLite ao acessar funções administrativas de importação.
