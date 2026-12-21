# Litoral Defense

Jogo top-down 2D em pixel art de defesa costeira inspirado em *Pacific Rim* (Mechs vs Kaijus), construído com Phaser 4. Escolha seu Jaeger Mech (**Cangaceiro de Ferro**, **Chumbo Grosso** ou **Onça Atômica**), cada um com 3 habilidades e 1 suprema fixas (mais a habilidade nativa **Mochila a Jato** em **D**), e defenda a **Base de Defesa** contra 30 ondas de kaijus emergindo do mar em três rotas (com opção de continuar no **Modo Infinito** após vencer). A onda 30 traz o kaiju chefe final (**Agora F*deu**). Você vence ao derrotá-lo e perde se a Base cair. De 3 a 6 jogadores jogam juntos online ou com bots aliados (bots completam o esquadrão automaticamente até no mínimo 3 Mechs), cada um com sua cor de assento.

Em tempo de execução o jogo não carrega arquivos externos de imagem ou som: toda a pixel art 2.5D (personagens e kaijus em 64×64→128×128, chefes em 96×96→192×192 e o Agora F*deu em 128×128→256×256 com animação em 8 direções, além de estruturas, coqueiros e prédios costeiros) é gerada por `tools/pixelart/build.mjs` e embutida em base64 (com as skins animadas do Cangaceiro de Ferro em `src/warrior-skin.js` e do Chumbo Grosso em `src/mage-skin.js`, geradas por `tools/build-warrior-skin.mjs` e `tools/build-mage-skin.mjs` a partir de folhas em `assets/warrior-skin/` e `assets/mage-skin/`), e todos os efeitos sonoros são sintetizados via WebAudio. Por isso o jogo roda direto de um arquivo local.

## Como Jogar

Abra `index.html` no navegador. O Phaser 4 carrega via CDN (requer conexão à internet). Se o navegador bloquear arquivos locais (`file://`), sirva a pasta localmente:

```sh
python -m http.server   # depois abra http://localhost:8000
```

No menu (**LITORAL DEFENSE**), escolha um Mech para ver suas 3 habilidades, 1 suprema, a passiva única e a **Mochila a Jato** nativa (fixa em **D**), e pressione **Enter** ou **JOGAR** para abrir o lobby:

- **INICIAR** (ou **Enter**) começa a partida (co-op em tempo real de 3 a 6 Mechs; bots completam o esquadrão automaticamente até no mínimo 3 Mechs).
- **DIFICULDADE** alterna entre **Normal** e **Difícil**.
- **+ ADICIONAR BOT** adiciona bots aliados na equipe (de 2 a 5 bots no lobby local), permitindo configurar o Mech (**TROCAR MECH**) e estilo de jogo (**ESTILO**).
- **Co-op Online**: digite seu nome e clique em **CRIAR SALA** ou digite um código e clique em **ENTRAR**.

## Controles

| Entrada | Ação |
|---|---|
| Botão direito | Mover o Mech ou atacar o kaiju clicado |
| A + clique esquerdo | Atacar-mover |
| S | Parar |
| Q / W / E / R | Habilidades (R é a Suprema). Habilidades miradas: pressione a tecla e clique com o botão esquerdo. |
| D | Mochila a Jato (nativa): decola e voa até o cursor por 2s, ignorando o terreno; recarga fixa de 10s. |
| Espaço | Destravar ou travar a câmera no Mech (a partida começa travada no seu personagem). Destravada, mova pelas bordas da tela, arraste com o botão do meio ou clique no minimapa. |
| Roda do mouse | Zoom (sobre o cursor) |
| V, 1–4 | Menu de construção: Torre Balística / Bateria de Mísseis / Torre Criogênica / Usina de Energia |
| Clique esquerdo | Selecionar estrutura ou Base de Defesa (evoluir/vender), ou inspecionar unidade |
| U | Evoluir a Base de Defesa |
| P / Esc | Abrir menu da partida (sem pausa; o jogo continua em tempo real) · **M** silencia |
| Botão de tela cheia (canto superior direito) | Entrar / sair da tela cheia — sempre visível no menu, no lobby, durante a partida e na tela de fim de jogo |

As teclas (exceto Q/W/E/R e D) podem ser reconfiguradas em **CONTROLES** no menu ou no menu da partida.

## Mecânicas

- **Ondas:** cada nova onda começa 8 s após a anterior ser eliminada. A cada 5 ondas surge um Kaiju Chefe (Enchente, Sereia do Capiroto, Pombo Raio, Tubatouro ou Sinistro), e na onda 30 chega o **Agora F*deu**.
- **Elites e Sub-Alfas:** a partir da onda 5, kaijus podem surgir como elites (**Acelerado**, **Blindado**, **Parasita**, **Volátil**). A partir da onda 8, ondas sem chefe trazem um kaiju **Sub-Alfa** liderando uma rota.
- **Modificadores de Onda:** a partir da onda 4, ondas periódicas (a cada 2 ondas sem chefe) ganham modificadores (**Frenesi**, **Carapaça**, **Enxame**).
- **Dificuldades (Normal / Difícil):** o modo **Difícil** traz kaijus mais rápidos, resistentes e letais, mais elites, menos créditos, menor regeneração das baterias costeiras, ressurgimento mais longo e ondas com dois chefes já a partir da onda 20 (vs onda 25 no Normal).
- **Rotas e Defesas:** cada rota possui Baterias Costeiras e Mechs aliados (Mech de Patrulha e Mech Artilheiro) que avançam a partir da Base. Enquanto qualquer Bateria Costeira estiver de pé, a Base de Defesa fica protegida por um escudo. Evoluir a Base também fortalece mechs aliados, baterias costeiras e torres construídas.
- **Créditos:** obtidos passivamente, por abates, recompensas de onda e **Usinas de Energia**. Você gasta em torres de defesa, melhorias, evoluções da Base e sorteios de módulos.
- **Módulos, Sinergias e Protocolos:** ao limpar cada onda seu Mech sobe de nível e escolhe 1 módulo de melhoria; combinar pares específicos no Nível 2+ ativa **Sinergias** automáticas. Ao derrotar chefes, você escolhe 1 **Protocolo de Chefe** (relíquia permanente na partida). A cada 5 níveis também aprimora uma habilidade até o Tier III. Não há mana, apenas recargas.
- **Habilidade Passiva Única:** cada Mech possui uma passiva exclusiva ativa desde o nível 1 que melhora automaticamente a cada 5 níveis — **Onda Cinética** no Cangaceiro de Ferro (chance por ataque de liberar onda de choque 360° com empurrão), **Módulo Termo-Crio** no Chumbo Grosso (explosão criogênica com lentidão a cada 4 ataques) e **Bobina Tesla** na Onça Atômica (raios em cadeia nos ataques básicos).
- **Mochila a Jato (nativa):** todos os mechs têm a tecla fixa **D**: o mech voa a 1,5× a sua velocidade normal por 2s na direção do cursor (fica suspenso se o cursor chegar perto), ignorando água, pedras, árvores e construções e limitado à borda do mapa; se o voo terminar sobre terreno bloqueado, pousa no ponto caminhável mais próximo. Fica alvo normal de ataques durante o voo, não pode atacar nem usar outras habilidades (somente presses dos últimos 0,4s do voo disparam ao pousar), e ordens de movimento clicadas no ar esperam o pouso. Atordoado, mantém a última direção. Recarga fixa de 10s e voo de 2s; a velocidade acompanha a velocidade normal do mech (módulos e sinergias de velocidade contam só por ela), sem aprimoramentos, e ela não aciona efeitos de conjuração de itens ou protocolos. Bots só a usam para escapar (retirada para a Base, sair de telegrafias/ameaças e fugir de corpo a corpo).
- **Torres Nível 3 Ramificadas:** ao evoluir uma estrutura do nível 2 para o 3, escolha entre duas especializações (ex.: *Canhão Railgun* vs *Sniper Anti-Titã*, *Mísseis Napalm* vs *Morteiro EMP*, *Zero Nitrogênio* vs *Ruptura Tática*, *Subestação Tática* vs *Refinaria*).
- **Combos Elementais:** combinar estados nos kaijus dispara reações automáticas: **Estilhaçar** (Congelado/Lento + Impacto), **Sobrecarga** (Vulnerável + Elétrico) e **Combustão** (Fogo + Tóxico).
- **Eventos de Mapa:** eventos secundários (*Cápsula de Suprimentos*, *Portador Dourado*, *Bateria Sob Cerco*) surgem periodicamente nas rotas.
- **Modo Infinito:** ao derrotar o Agora F*deu na onda 30, escolha entre encerrar com vitória ou continuar nas ondas 31+ com escalonamento contínuo.

## Co-op Online

Requer Node 22+. Sem dependências externas.

1. Inicie o servidor: `node server/server.mjs` (porta padrão `8080`).
2. Opcionalmente compartilhe via túnel (ex.: `cloudflared tunnel --url http://localhost:8080`).
3. Todos abrem o link, clicam em **JOGAR**, digitam o nome, o anfitrião cria a sala e compartilha o código de 4 letras, todos marcam **PRONTO** e o anfitrião clica em **INICIAR**.

Opções do servidor: `--port N` e `--grace S`.

## Desenvolvimento

JavaScript puro sem etapa de build. Os scripts carregam em ordem em `index.html`. Todos os números de balanceamento estão em `src/config.js` (veja `CLAUDE.md` para a arquitetura).

```sh
node tools/pixelart/build.mjs               # regenera src/sprites.js e src/world-sprites.js (pixel art 2.5D; --preview gera folhas de prévia)
node tools/build-warrior-skin.mjs <pasta>   # gera assets/warrior-skin/ e src/warrior-skin.js (skin animada do Cangaceiro de Ferro)
node tools/build-mage-skin.mjs <pasta>      # gera assets/mage-skin/ e src/mage-skin.js (skin animada do Chumbo Grosso)
node .claude/skills/verify-lane-reachability/scripts/check.mjs   # valida rotas e construções do mapa
node tools/sim.mjs --quick                  # simulação headless de balanceamento (.verify/artifacts/)
node tools/sim.mjs --hero mage --players 3 --difficulty hard --map orla --seeds 4 --waves 20
node tools/sim.mjs --party warrior,mage,archer --quick   # party mista (um assento por herói)
node tools/sim.mjs --hero warrior --quick --compare .verify/artifacts/balance-report-ANTERIOR.json
node server/test-clients.mjs                # testes do servidor co-op
```

Flags da simulação: `--hero`, `--loadout`, `--party`, `--strategy`, `--seeds`, `--waves`, `--players`, `--difficulty`, `--map`, `--workers`, `--profile`, `--set path=valor`, `--full-json` (mantém o log bruto de cada run no JSON) e `--compare relatorio.json` (imprime deltas de ondas, mortes, DPS e flags). Sem `--strategy`, o sweep roda as estratégias padrão (`carry`, `turtle`, `economy`, `idle`; `keepRush` e `balanced` só com `--strategy`); `--players 5` ou `6` usa os cenários extras de `CONFIG.sim.extraScenarios`. O relatório sinaliza lutas de chefe com mediana abaixo de 20 s e taxa de vitórias fora da faixa de cada dificuldade. O JSON traz `config` na raiz e, por cenário, só os agregados; `--full-json` adiciona `runs`.

```
assets/         folhas PNG e prévias das skins animadas (assets/warrior-skin/, assets/mage-skin/)
src/scenes/     menu, lobby, loading, game, HUD, wiki, game over, editor de mapa
src/entities/   mechs (heróis), kaijus, chefes, aliados, defesas, baterias, base, projéteis
src/heroes/     kits de habilidades dos 3 mechs
src/systems/    ondas, eventos, pathing, terreno 2D, combate, economia, módulos, relíquias, rede
src/sim/        bot de simulação e relatórios
server/         servidor co-op (WebSocket + salas)
tools/          gerador de pixel art 2.5D (tools/pixelart/build.mjs), builders das skins (tools/build-warrior-skin.mjs, tools/build-mage-skin.mjs, tools/skin-builder.mjs) e CLI da simulação
```
