# Busto experimental — construção e performance (fase 3)

Escopo: somente `/?portrait=variant-bust-test` e
`src/components/hero-ascii-engine-variant-bust-test.tsx`. **A rota `/` neste
checkout monta `hero-ascii-engine-bust.tsx`, não o head-only**; o head-only
permanece acessível por `/?portrait=head-only`. Nenhum dos dois motores foi
modificado. Os cinco mapas, as fotografias, o fade, as cores, a geometria e a
chuva são compartilhados sem alterações. O snapshot anterior idêntico ao motor
experimental inicial está em `hero-ascii-engine-bust-baseline.tsx`.

## Causas verificadas

- O `form` terminava invariavelmente após **3.200 ms**. O primeiro
  `refineMedium` usava o mapa medium completo, inclusive onde a célula coarse
  não havia recebido uma partícula. Assim, a aparição abrupta era uma
  consequência real da troca de cache; aumentar somente a duração não a
  elimina em execuções com lacunas.
- O teste `delta < 1000 / 30` no loop rejeitava intervalos de dois refreshes
  de 60 Hz medidos em torno de **33,3 ms**, atrasando muitos desenhos para
  ~50 ms. Na captura instrumentada inicial a chuva, sem sweep, teve intervalo
  médio de ~44,5 ms. Há portanto um problema de pacing independente dos
  sweeps. A simulação e o desenho continuam no mesmo loop, com `dt` máximo
  de 100 ms; frames mais lentos não disparam uma sequência de compensação.
- O sweep percorreu todos os tiles do mapa mesmo quando não apareciam na
  viewport; o `form` desenhou também tiles offscreen. O refinamento fine
  inicial atingiu ~3.963 `drawImage` por frame na amostra instrumentada
  inicial. A chuva utilizou ~3.000 `fillText` por frame nessa mesma amostra.
  A medição detalhada envolve hooks de Canvas e `asciiDebug`, portanto não
  substitui o benchmark sem instrumentação.
- `paintRain` repetia dez `measureText` em todos os frames. O cálculo agora
  ocorre somente no resize, conservando exatamente as fontes e larguras.
  Caches de expressão/LOD continuam sendo construídos somente no resize.
  O cache auxiliar de células fisicamente construídas é reconstruído somente
  quando alguma partícula termina o assentamento; não pinta letras sem dono.

## Construção

O `form` passou de **3.200 para 4.800 ms**; a janela original de voo
(260–470 ms) e o orçamento baseado em partículas reais foram preservados.
Destinos coarse neutros: **1.511**, apurados do mapa usado pela engine. Na
viewport 1440 × 900, a medição inicial obteve **976 destinos visíveis**,
**1.324 capturas**, **940 destinos visíveis assentados** e **36 lacunas
visíveis** no hold (linhas coarse 35–39, parte inferior). Esse número não
inclui células fora da viewport.

Com a geometria medida a 1440 × 900, a largura do fluxo da chuva é
15,756 px e a do coarse é 16,5 px; existem aproximadamente **57 colunas
de fluxo** sobre a largura inteira do busto e **41** sobre a faixa do busto
visível. Somando os intervalos reais de emissão parametrizados por coluna:
capacidade nominal de ~**543 partículas/s** sobre o busto completo e
~**381 partículas/s** sobre sua região visível. Isso **não** significa
captura garantida: uma partícula precisa cruzar a janela elegível de um
destino livre, e as emissões inicialmente acima do Canvas demoram a chegar
às últimas linhas. Não houve mudança na geometria, densidade ou velocidade
da chuva.

Durante os refinamentos e o primeiro hold neutro, a engine só desenha regiões
medium/fine cujos pais coarse já tenham uma partícula assentada. A captura
física continua durante essas fases enquanto houver destinos visíveis por
preencher, até o final do primeiro hold; nenhuma partícula é criada,
teletransportada ou reiniciada. Para evitar multiplicar blits no hold, as
regiões ocupadas são compostas em um cache auxiliar somente quando o conjunto
assentado muda. Lacunas que persistirem ficam honestamente vazias até a
transição de expressão seguinte, sem serem escondidas pelo cache completo.

## Timing

Chuva 1.750 ms; formação **3.200 → 4.800 ms**; coarse→medium 850 ms;
pausa medium 300 ms; medium→fine 850 ms; cada um dos cinco holds 5.000 ms;
cada transição de expressão 750 + 850 ms; fine→medium 750 ms;
medium→coarse 750 ms; dissolução 1.600 ms. Ciclo total **41.450 →
43.050 ms**. Não houve ajuste global dos sweeps, nem fallback a 20 FPS.

## Medições e limites

Os JSON e os vídeos de teste ficam exclusivamente em
`/tmp/opencode/bust-performance-phase3/`. `before-*` é a build inicial,
`after-*` é uma medição intermediária **antes** da correção do pacing e do
cache auxiliar; `final-*` corresponde à implementação final. Cada benchmark
usa Brave headless, build de produção, DPR 1, viewport fixa, sem overlay
de debug e sem gravação. Os intervalos de `requestAnimationFrame` nesses
arquivos são os do *display*, **não** os intervalos dos desenhos a 30 FPS;
o trace de desenho separado é necessário para medir FPS efetivo da engine.
`TaskDuration` inclui trabalho do restante da página. Testes com gravação e
debug são separados justamente para não confundir seus custos com FPS normal.

### Resultados observados

Em execuções **isoladas** de 12 s com os mesmos hooks de contagem do Canvas
e `asciiDebug=1`, em Brave headless 1440 × 900 / DPR 1:

| Intervalo entre desenhos | Anterior | Novo |
| --- | ---: | ---: |
| FPS efetivo médio | 22,00 | 30,00 |
| p95 / p99 | 50,8 / 52,4 ms | 34,1 / 35,2 ms |
| Máximo | 74,6 ms | 37,2 ms |
| `drawImage` por frame de form (média) | 1.487 | 1.243 |
| `drawImage` no primeiro sweep fine (média) | 4.292 | 4.234 |

O número de blits iluminados por tile foi preservado; o ganho de pacing não
representa remoção do feixe. O recorte de 12 s inclui fases distintas após
o primeiro sweep, pois o ciclo novo dura mais; não utilizar as capturas no
último frame como comparação de progresso à mesma hora.

Na medição de produção **sem hooks, debug ou gravação**, um ciclo por
viewport (`before-*` vs `final-*`; `TaskDuration` em segundos para toda a
página, intervalo p99 de rAF do display, não de desenho):

| Viewport | TaskDuration antes → depois | rAF p99 antes → depois |
| --- | ---: | ---: |
| 1440 × 900 | 27,47 → 38,46 s | 83,3 → 83,3 ms |
| 1920 × 1080 | 33,80 → 34,53 s | 100 → 83,4 ms |
| 1366 × 768 | 31,36 → 26,79 s | 100 → 50 ms |

**A melhora de custo de CPU no ciclo inteiro não foi demonstrada** em todos
os tamanhos: 1440 × 900 regrediu nessa amostragem, em parte porque o loop
agora efetivamente desenha mais frames, e o primeiro teste nessa viewport
coincidiu com outro browser instrumentado. Picos de rAF nas transições de
expressão persistiram no benchmark não instrumentado. Não usar a amostra
isolada de 12 s para afirmar estabilidade universal dos cinco sweeps.
O trace opcional `?asciiProfile=1` separa simulação, chuva e retrato: na
gravação instrumentada de dois ciclos, as transições fine custaram cerca de
10–11 ms de CPU de sweep por frame, versus ~2 ms da chuva e ~0,7 ms da
simulação. Essa gravação **não** é benchmark normal.

O perfil de Canvas contou `drawImage` e `fillText` por frame; o contador de
`measureText` no Canvas visível caiu para zero após o resize. Os caches dos
15 pares expressão/LOD (normal + iluminado) são montados no resize; não há
reconstrução programada durante um sweep. Como as dimensões físicas crescem
com o DPR, só esses 30 bitmaps podem consumir centenas de MB em DPR 2; os
caches auxiliares de ocupação acrescentam no máximo um bitmap por LOD
neutro, alocado sob demanda. Não há trace conclusivo de garbage collection:
GC não foi demonstrado nem descartado como causa de spikes. Os benchmarks
controlados usam DPR 1; DPR 2 precisa de teste separado.

No vídeo/debug (`validation.json`, amostras a cada ~450 ms), no primeiro
form, havia 1.380 capturas e 968/976 destinos visíveis assentados na
amostra de ~96% de progresso; no primeiro frame amostrado de `refineMedium`,
1.399 capturas e 975/976 assentados, mantendo a célula remanescente vazia
até uma partícula real assentar. No primeiro hold, **976/976**. No segundo
ciclo, o primeiro `refineMedium` amostrado também tinha **976/976**.
O baseline isolado tinha 1.329 capturas e 949/976 destinos visíveis
assentados após a construção, em outra execução; o baseline instrumentado
anterior registrou 1.324 capturas e 940/976. Não foram observados pixels
coarse surgindo como preenchimento artificial no primeiro sweep, mas a
variabilidade da chuva e do hardware demanda avaliação visual em máquina
alvo.

Uma execução **separada** com `asciiProfile=1` por 13 s
(`capture-metrics.json`) apurou **1.402 capturas e 1.402 assentamentos**,
976/976 destinos visíveis assentados, voo efetivo médio **382 ms**, p95
**467 ms**, máximo **500 ms** (o parâmetro máximo de voo é 470 ms, mais até
um frame de quantização). Capturas por intervalo de 400 ms desde o começo
da construção: **231, 172, 154, 142, 134, 129, 124, 119, 116, 21, 23,
21**; houve ainda 16 capturas físicas após o término do `form`. Essa
distribuição é front-loaded como o orçamento existente, mas não exige
aceleração do voo: cada partícula conserva 260–470 ms de trajetória.
Foram emitidas 13.704 partículas de todos os fluxos durante a janela de
13 s, não apenas da área visível; essa contagem não equivale ao número de
candidatas elegíveis para captura. Na execução amostrada todos os destinos
visíveis já tinham assentado antes de precisar construir o cache auxiliar
(`cacheRebuilds=0`); em execuções incompletas ele é criado sob demanda.

`bust-full-cycle.webm` (~45 s) cobre o retorno à chuva;
`bust-two-cycles.webm` (~106 s) verifica a continuidade física e as cinco
expressões em mais de um ciclo. `construction-comparison.webm` coloca o
baseline **à esquerda** e o motor novo **à direita**, cada um iniciado
após a engine ficar pronta; sua captura de vídeo afeta a performance e não
substitui benchmarks. `validation.json` não contém erros de console/página.
`detail-baseline-isolated.json`, `detail-final.json` e os `*-{viewport}.json`
guardam os dados brutos.

Uma comparação **sequencial**, isolando cada engine e cada viewport por 12 s
em build de produção, sem vídeo/debug, com o mesmo hook leve de `clearRect`
para medir desenhos efetivos (`quick-comparison.json`), registrou:

| Viewport | FPS anterior → novo | p95 anterior → novo | p99 anterior → novo | TaskDuration anterior → novo |
| --- | ---: | ---: | ---: | ---: |
| 1440 × 900 | 20,5 → 27,3 | 70 → 55,9 ms | 106,8 → 66,6 ms | 9,80 → 9,40 s |
| 1920 × 1080 | 21,5 → 25,7 | 51,1 → 66,2 ms | 87,3 → 80,8 ms | 8,68 → 9,76 s |
| 1366 × 768 | 22,2 → 30,0 | 51,1 → 33,9 ms | 52,1 → 34,3 ms | 5,53 → 4,13 s |

Há ganho claro de pacing, mas **não** 30 FPS sustentados nas duas maiores
viewports nesta máquina/headless. Em 1920 × 1080 houve regressão de p95 e
de custo de CPU nessa janela, mesmo com FPS médio maior. A amostragem ainda
inclui apenas chuva, construção e primeira transição, não as cinco expressões;
os JSON de ciclo completo acima permanecem necessários para essa análise.
`interactions.json` confirma resize durante construção e primeiro sweep com
capturas preservadas, pausa/retomada fora da viewport, reduced motion, mobile
sem overflow e nenhum erro de console/página. A tentativa de ocultar outra
aba no Brave headless não tornou `document.hidden` verdadeiro; **não**
constitui validação da pausa por visibilidade de aba. O botão de pausa está
desabilitado na interface atual, como no snapshot original; sua interação
manual também não foi validada.

Limites: a disponibilidade das células inferiores depende dos fluxos de chuva
que passam fisicamente à frente de destinos elegíveis. Nem todos os 1.511
destinos são visíveis; não se deve equiparar capturas totais a completude
visível. As expressões finais têm outros padrões de ocupação (smile tem 1.588
células coarse), então a dissolução não consegue produzir mais partículas do
que as capturadas na expressão neutra. A iluminação dupla dos glifos é
mantida; não foi trocada por efeito mais barato visualmente diferente.
