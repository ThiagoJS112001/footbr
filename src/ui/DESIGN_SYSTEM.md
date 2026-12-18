# Identidade visual do FootBR

A referência principal é o dashboard fornecido pelo usuário: futebol moderno, fundo azul-marinho, painéis azul-petróleo, verde como cor de ação, hierarquia clara e densidade de informação moderada. A interface é em português brasileiro.

## Tema único

`theme.css` centraliza cores, superfícies, sombras, raios, espaçamentos, largura da navegação e fundos fotográficos. `global.css` carrega Inter variável a partir do pacote local; não há dependência de fontes remotas.

| Papel | Token | Cor |
| --- | --- | --- |
| Fundo | `--bg` | `#07131F` |
| Navegação | `--sidebar` | `#0B1928` |
| Painéis | `--surface` | `#102331` |
| Ação principal | `--accent` | `#00C83C` |
| Verde secundário | `--accent-dark` | `#008F35` |
| Texto | `--text` | `#F5F7FA` |
| Texto secundário | `--muted` | `#A9B6C5` |
| Bordas | `--line` | `#29404D` |

Use os tokens existentes em novas telas. Amarelo e vermelho representam recuperação, lesão, suspensão, resultado ou alerta financeiro. Não são cores decorativas de fundo. Escudos têm cores próprias para identificar clubes fictícios, definidas na mesma folha de tema.

## Componentes

- `Brand`: escudo oficial do FootBR e assinatura “Manager de Futebol”. A interface e o favicon usam `public/footbr-logo.png`, e o Windows usa `desktop/footbr.ico`.
- `Icon`: ícones Lucide, normalmente 21 px, traço 1,8; decorativos para leitores de tela.
- `Panel` e `StatCard`: título, ícone, ação opcional, conteúdo e rodapé consistentes.
- `DataTable`: alinhamento numérico, ordenação, paginação, destaque do clube e rolagem interna.
- `ClubBadge`: escudos vetoriais estáveis a partir do nome dos clubes.
- `TacticalPitch`: campo vetorial que acompanha a formação e os titulares existentes.
- `PlayerAvatar`: silhueta de uniforme, sem representar uma foto real do atleta.
- `PageHeader`: hierarquia de página compartilhada.

Botões principais usam `primaryButton`, secundários `secondaryButton` e links de navegação `textButton`. Há estados hover, active, disabled e foco visível. Novos componentes devem consumir o tema, evitando cores e fontes isoladas.

## Estrutura

A navegação reúne as telas implementadas, incluindo copa, base e diretoria. Não adicionar opções para funções ausentes. Em desktop, a lateral fica fixa e o topo permanece visível ao rolar. Em larguras menores, a lateral passa a ícones com nomes acessíveis; cards, formulários e barra superior se reorganizam. Tabelas largas rolam dentro do painel.

A Central do Clube usa dados da carreira: próxima partida de liga/copa, resumo pós-jogo, classificação, destaques, contas, condição, meta/confiança da diretoria, propostas e notícias existentes. Sem resultados ou receitas inventados para reproduzir a imagem.

A central permite jogar com a escalação atual e dá prioridade a avisos de preparação. Principal, Reserva e Copa são planos salvos por clube na escalação. Especialidades usam badges discretos e explicação na ficha/comparação; perfis de clube e clássicos usam os mesmos tokens do tema. No mercado, selecionar um jogador leva à negociação, que informa taxa, salário, saldo e custo estimado pelas semanas de liga do contrato. A tabela provisória da partida é explicitamente uma projeção, sem modificar a tabela oficial. A narrativa deriva de chutes e eventos reais da simulação.

“Avançar” abre a preparação da próxima competição; na escalação, inicia a partida; no resultado, retorna ao painel. Fica indisponível durante jogos e ao encerrar a temporada. Após demissão, leva às propostas na diretoria. Filtros, fichas e rascunhos de negociação permanecem durante a navegação; iniciar/carregar outra carreira reinicia essas preferências de tela.

O treinador aparece como “Você”, pois não há cadastro de nome. As datas representam os intervalos de sete dias do motor, com início visual em 12 de janeiro de 2026 e ano incrementado por temporada. A liga aparece na quarta-feira e a copa no sábado correspondente, entre rodadas da liga. Não há configuração de horários nem agenda de treinos.

## Preparação de partida

**Escalação** concentra a estratégia da equipe (formação, postura e marcação), o campo, os titulares, o banco e os não relacionados. **Tática e Instruções** reúne planos por clube, condição dos titulares e relatório do adversário. Os indicadores e as ações de escalar automaticamente e jogar ficam disponíveis nas duas abas. A condição média acima de 80% é adequada, de 65% a 80% pede atenção e abaixo de 65% sinaliza desgaste elevado. A lista mantém o limite de condição abaixo de 70% para identificar titulares cansados. Essas faixas são visuais.

O motor já usa postura para modificar criação e exposição, e marcação para modificar defesa e cartões. O atributo de passe influencia a construção das jogadas e a narração registra pressão a partir das finalizações. Instruções adicionais precisam de efeitos próprios para justificar um controle. Ritmo poderia alterar a frequência de ações e o gasto de energia. Estilo de passe poderia equilibrar retenção e progressão da bola. Pressão independente só faria sentido se influenciasse a recuperação de posse de uma forma que a marcação atual não cobre. Antes de expor esses controles, seria preciso testar o balanceamento, definir o comportamento da IA e preservar as regras usadas na retomada das partidas gravadas.

## Imagem de estádio

`assets/stadium-night.webp` é um fundo original gerado com a ferramenta integrada de imagens. A versão WebP tem aproximadamente 206 KiB. Sobreposições do tema preservam o contraste dos textos. O fundo é decorativo; não contém dados necessários à navegação.

O prompt e a origem estão em [assets/README.md](assets/README.md). Não copiar clubes, fotos de atletas ou marcas reais do exemplo para o banco fictício do jogo.
