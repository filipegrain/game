# Litoral Defense

Jogo top-down 2D em pixel art de defesa costeira inspirado em *Pacific Rim* (Mechs vs Kaijus), construído com Phaser 4. Escolha seu Jaeger Mech (**Cangaceiro de Ferro**, **Chumbo Grosso** ou **Onça Atômica**), cada um com 3 habilidades e 1 suprema fixas (mais a habilidade nativa **Mochila a Jato** em **D**), e defenda a **Base de Defesa** contra 30 ondas de kaijus emergindo do mar em três rotas (com opção de continuar no **Modo Infinito** após vencer). A onda 30 traz o kaiju chefe final (**Agora F*deu**). Você vence ao derrotá-lo e perde se a Base cair. De 3 a 6 jogadores jogam juntos online ou com bots aliados (bots completam o esquadrão automaticamente até no mínimo 3 Mechs), cada um com sua cor de assento.

Em tempo de execução, as imagens são embutidas em base64: a pixel art 2.5D (o golem, os coqueiros, os prédios costeiros e as rochas) é gerada por `tools/pixelart/build.mjs`, assim como as folhas animadas dos sete kaijus comuns, do Sub-Alfa e dos seis chefes (renderizadas de modelos 3D animados, em 8 direções, com poses ligadas às mecânicas de cada um), as das defesas aliadas (construções, baterias costeiras e Base, com torretas que miram em 8 direções, e os mechs de rota) e as dos heróis (do Cangaceiro de Ferro em `src/warrior-skin.js`, do Chumbo Grosso em `src/mage-skin.js` e da Onça Atômica em `src/archer-skin.js`, renderizadas dos modelos 3D em `assets/models/` por `tools/models/render-skin.mjs`), e os ícones de habilidades, módulos, protocolos e efeitos das ondas são desenhados em SVG por `src/icons.js`. O áudio usa pacotes **CC0** (`assets/audio/sfx/`, `assets/audio/music/` e `assets/audio/ambient/`, créditos em `assets/audio/CREDITS.md`) tocados por `src/systems/Audio.js` via WebAudio com variação de pitch, atenuação para efeitos de aliados, loops contínuos e crossfade musical — e cai automaticamente para o sintetizador WebAudio de `Feel.js` se o jogo for aberto direto via `file://`.

## Como Jogar

O Phaser 4 carrega via CDN (requer conexão à internet). A forma **recomendada** de rodar o jogo é pelo servidor Node incluso:

```sh
node server/server.mjs   # depois abra http://localhost:8080
```

Você também pode usar um servidor HTTP simples (`python -m http.server` em `http://localhost:8000`) ou abrir `index.html` direto no navegador (`file://`), com estas diferenças:

| Recurso | `node server/server.mjs` (recomendado) | `python -m http.server` | Abrir `index.html` direto (`file://`) |
|---|---|---|---|
| **Áudio CC0** (SFX, músicas e oceano) | Completo (`assets/audio/`) | Completo (`assets/audio/`) | Bloqueado pelo navegador (`fetch` / CORS): cai no sintetizador de `Feel.js`, **sem música** |
| **Co-op Online** (salas com código) | Disponível | Indisponível (só local com bots) | Indisponível (só local com bots) |
| **Editor de Mapas** | Salva direto em `src/map.js` (`PUT /editor/map`, restrito a `localhost`) | Abre o seletor de arquivos do navegador | Abre o seletor de arquivos do navegador |
| **Progresso local** (`localStorage`) | Estável em `localhost:8080` | Estável em `localhost:8000` | Pode ser isolado ou limitado pelo navegador (recordes, controles, bots e volumes) |

No menu (**LITORAL DEFENSE**), escolha um Mech para ver suas 3 habilidades, 1 suprema, a passiva única e a **Mochila a Jato** nativa (fixa em **D**), e pressione **Enter** ou **JOGAR** para abrir o lobby:

- **INICIAR** (ou **Enter**) começa a partida (co-op em tempo real de 3 a 6 Mechs; bots completam o esquadrão automaticamente até no mínimo 3 Mechs).
- **ASSISTIR PARTIDA DE BOTS** começa a mesma partida (esquadrão, modo e dificuldade na tela) com um bot também no seu lugar, para você só assistir (veja *Assistir partida de bots*).
- **MODO** alterna entre **Normal** e **Só Chefes** (só as ondas de chefe; veja Mecânicas).
- **DIFICULDADE** alterna entre **Normal** e **Difícil**.
- **+ ADICIONAR BOT** adiciona bots aliados na equipe (de 2 a 5 bots no lobby local), permitindo configurar o Mech (**TROCAR MECH**) e estilo de jogo (**ESTILO**).
- **Co-op Online**: digite seu nome e clique em **CRIAR SALA** ou digite um código e clique em **ENTRAR**.

No menu, **WIKI** abre as fichas de mechs, habilidades, módulos, protocolos, kaijus (com os afixos de elite e os efeitos de onda) e defesas, cada uma com seu ícone ou figura, e **MODELOS 3D** abre a página `models.html`: uma lista com todos os modelos 3D (mechs, chefes, kaijus e defesas); clique em um (ou use ↑ / ↓) para girá-lo, dar zoom e ver suas animações (o visualizador carrega o three.js via CDN).

## Controles

| Entrada | Ação |
|---|---|
| Botão direito | Mover o Mech ou atacar o kaiju clicado |
| A + clique esquerdo | Atacar-mover |
| S | Parar |
| Q / W / E / R | Habilidades (R é a Suprema). Habilidades miradas: pressione a tecla e clique com o botão esquerdo. No Cangaceiro de Ferro, pressionar **E** duas vezes planta o Sinalizador Tático nos seus pés. |
| D | Mochila a Jato (nativa): decola e voa para frente na direção em que o mech está olhando por 0,8s, ignorando o terreno, imune e sem poder atacar; recarga fixa de 10s. |
| Espaço | Destravar ou travar a câmera no Mech (a partida começa travada no seu personagem). Destravada, mova pelas bordas da tela, arraste com o botão do meio ou clique no minimapa. |
| Roda do mouse | Zoom (sobre o cursor) |
| 1–4 | Construir: Torre Balística / Bateria de Mísseis / Torre Criogênica / Usina de Energia. Os botões ficam sempre visíveis na parte de baixo da tela, à direita das habilidades. O seletor **MÁX**, no início dessa fileira, à esquerda dos botões de torre, compra o maior nível que seus créditos cobrem e escolhe sozinho a especialização das torres de nível 3. |
| Q / W / E / R, D (com cards de escolha abertos) | Escolher o card marcado com a tecla; **D** sorteia novos módulos. Ao aprimorar uma habilidade, cada card usa a tecla da própria habilidade (Q / W / E / R). Sem cards na tela, as teclas voltam às habilidades. |
| Clique esquerdo | Selecionar estrutura ou Base de Defesa (evoluir/vender), ou inspecionar unidade |
| U | Evoluir a Base de Defesa |
| P / Esc | Abrir menu da partida (sem pausa; o jogo continua em tempo real) · **M** silencia (o botão de silenciar e os controles de volume **SFX**, **MÚSICA** e **AMBIENTE** ficam na barra do topo, à esquerda do MENU, e também no menu da partida) |
| Botão de tela cheia (canto superior direito; na partida, à direita do MENU) | Entrar / sair da tela cheia — sempre visível no menu, no lobby, durante a partida e na tela de fim de jogo |

As teclas (exceto Q/W/E/R e D) podem ser reconfiguradas em **CONTROLES** no menu ou no menu da partida.

### Assistir partida de bots

| Entrada | Ação |
|---|---|
| **−** / **+** (teclado, teclado numérico ou os botões na barra do topo) | Diminuir / aumentar a velocidade: 0,5×, 1×, 2×, 4× ou 8×. Se o computador não acompanhar, a velocidade real aparece ao lado. |
| 1–6 ou clique em um mech | Acompanhar esse bot: a câmera o segue e o painel mostra a vida, as habilidades e os créditos dele |
| Clique em unidade ou estrutura | Inspecionar |
| Espaço, roda do mouse, botão do meio, bordas, minimapa, M, P / Esc | Como em uma partida normal |

Os bots lutam, constroem e escolhem os aprimoramentos sozinhos: quem assiste não dá ordens, e os botões de construção, evolução e venda não aparecem. Ao vencer a onda 30, você escolhe entre encerrar e seguir no Modo Infinito. A partida não conta para o recorde nem para o histórico.

## Mecânicas

- **Ondas:** a primeira onda começa após 30 s e cada nova onda 10 s após a anterior ser eliminada. A cada 5 ondas surge um Kaiju Chefe (Enchente, Sereia do Capiroto, Pombo Raio, Tubatouro ou Sinistro) sempre na trilha do meio, e na onda 30 chega o **Agora F*deu**. Toda onda de chefe traz um só chefe; a partir da onda 25 (e no modo infinito) ele vem reforçado, com mais vida, dano e recompensa. Todos os chefes são agressivos: caçam o mech mais próximo, aceleram para alcançá-lo, atacam corpo a corpo e nunca recuam; as habilidades só começam quando há um alvo por perto (a investida do Tubatouro parte de mais longe, para encurtar a distância).
- **Modo Só Chefes:** para testar as lutas de chefe mais rápido. A partida pula direto para as ondas 5, 10, 15, 20, 25 e 30, cada uma com o chefe e os kaijus que ela teria no modo normal. Antes de cada chefe, as ondas puladas são creditadas uma por segundo, como se vencidas: nível, módulo, aprimoramentos, níveis da Base liberados, recompensa da onda, abates, renda pelo tempo de luta estimado e a recompensa do evento de mapa. Depois há 40 s para escolher e construir, e os bots gastam os pontos e os créditos deles sozinhos. A dificuldade escolhida continua valendo, e a partida não conta para o recorde nem para o histórico.
- **Elites e Sub-Alfas:** a partir da onda 5, kaijus podem surgir como elites (**Acelerado**, **Blindado**, **Parasita**, **Volátil**). A partir da onda 8, ondas sem chefe trazem um kaiju **Sub-Alfa** liderando uma rota, com corpo próprio (o Tenente) e os atributos de um Couraçado ou Rastejante reforçado.
- **Modificadores de Onda:** a partir da onda 4, ondas periódicas (a cada 2 ondas sem chefe) ganham modificadores (**Frenesi**, **Carapaça**, **Enxame**).
- **Dificuldades (Normal / Difícil):** o modo **Difícil** traz kaijus mais rápidos, resistentes e letais, mais elites, menos créditos, menor regeneração das baterias costeiras, ressurgimento mais longo e chefes reforçados já a partir da onda 20 (vs onda 25 no Normal).
- **Curva de Pressão:** em todas as ondas os kaijus comuns recebem vida e dano extras: a vida extra tem o pico entre as ondas 5 e 10 e cai aos poucos até a onda 30, enquanto o dano extra sobe até a onda 30, para que as rotas sejam disputadas do começo ao fim.
- **Rotas e Defesas:** cada rota possui Baterias Costeiras e Mechs aliados (Mech de Patrulha e Mech Artilheiro) que chegam à frente da rota a cada onda e avançam contra os kaijus; numa rota sem baterias de pé, eles se reúnem perto da Base. O mapa é widescreen (16:9). A Base fica no lado oeste (esquerdo) do mapa e os kaijus emergem do oceano a leste (direito), pelas rotas Norte, Centro e Sul. Enquanto qualquer Bateria Costeira estiver de pé, a Base de Defesa fica protegida por um escudo. Evoluir a Base também fortalece mechs aliados, baterias costeiras e torres construídas.
- **Créditos:** obtidos passivamente, por abates, recompensas de onda e **Usinas de Energia**. Você gasta em torres de defesa, melhorias, evoluções da Base e sorteios de módulos.
- **Módulos, Sinergias e Protocolos:** ao limpar cada onda seu Mech sobe de nível e escolhe 1 módulo de melhoria; combinar pares específicos no Nível 2+ ativa **Sinergias** automáticas. Ao derrotar chefes, você escolhe 1 **Protocolo de Chefe** (relíquia permanente na partida). A cada 4 níveis também aprimora uma habilidade até o Tier III. Não há mana, apenas recargas. As escolhas aparecem quando a onda acaba, como **cards grandes no meio da tela**, cada um com o seu atalho. Eles nunca aparecem durante uma onda: se a próxima começar antes de você escolher, os cards somem e voltam no fim dela. O jogo não pausa, e o botão direito continua movendo o Mech através deles.
- **Habilidade Passiva Única:** cada Mech possui uma passiva exclusiva ativa desde o nível 1 que melhora automaticamente a cada 4 níveis — **Onda Cinética** no Cangaceiro de Ferro (chance por ataque de liberar onda de choque 360° com empurrão), **Módulo Termo-Crio** no Chumbo Grosso (explosão criogênica com lentidão a cada 4 ataques) e **Bobina Tesla** na Onça Atômica (raios em cadeia nos ataques básicos).
- **Porte dos Mechs:** o Chumbo Grosso é o mais alto; o Cangaceiro de Ferro e a Onça Atômica têm o mesmo porte (só visual: alcance e colisão não mudam).
- **Lâmina de Plasma:** o ataque básico do Cangaceiro de Ferro alterna um corte de direita e um de revés, cada um com avanço, rastro de plasma e um arco no chão do tamanho exato do cone atingido.
- **Lasers:** o ataque básico da Onça Atômica é um tiro de laser verde e fino (mais dois tiros extras em kaijus próximos), e o do Chumbo Grosso, um tiro de laser roxo que explode em pequena área. Cada tiro é um pequeno traço de luz que voa até o alvo, e uma Parede de Plasma no caminho amplifica o disparo.
- **Mini Torreta:** a suprema da Onça Atômica acompanha o Mech. Se ele for destruído enquanto ela está ativa, a torreta passa a se mover e caçar kaijus sozinha, como um mech aliado de rota (primeiro na rota mais próxima), até seu tempo acabar, ser destruída ou o Mech voltar, quando retorna para o lado dele.
- **Leitura da tela:** tudo que fere os jogadores aparece em **vermelho** (ataques, áreas e tiros de kaijus e chefes). Do seu lado, tiros e habilidades têm a cor do Mech: **azul** no Cangaceiro de Ferro, **roxo** no Chumbo Grosso e **verde** na Onça Atômica; torres, mechs aliados e os abrigos seguros contra golpes de chefes são azuis. O ponto fraco aberto de um chefe brilha em **amarelo**. As áreas são quase transparentes e a borda fica mais forte quando o golpe está para cair. Só aparecem os números de dano do seu mech, e golpes seguidos no mesmo grupo são somados. Os efeitos dos aliados e das torres ficam sempre fracos, para os do seu mech se destacarem, e um contorno vermelho leve surge aos pés do seu mech quando ele está numa área prestes a ser atingida. O nome de um elite comum aparece ao passar o cursor sobre ele.
- **Relógio e aliados abatidos:** a barra do topo mostra o tempo da partida (mm:ss), à esquerda da vida da Base. Ele conta o tempo de jogo: acompanha a velocidade ao assistir bots e, online, é o tempo da sala. Quando o Mech de um aliado é destruído, uma linha com o nome e a cor dele aparece no canto superior esquerdo e conta quantos segundos faltam para ele voltar.
- **Cura da Base:** ao lado da Base (até 160 px das paredes) e sem kaijus a menos de 500 px, o Mech recupera vida 2× mais rápido. Enquanto cura, um anel verde pulsa aos pés dele com sinais de **+** subindo, e a barra de vida do painel ganha um contorno claro e mostra a recuperação por segundo (**+N/s BASE**). Vale para todos os Mechs, bots incluídos.
- **Mochila a Jato (nativa):** todos os mechs têm a tecla fixa **D**: o mech voa a 2,1× a sua velocidade normal por 0,8s para frente na direção em que está olhando (não segue o cursor), ignorando água, pedras, árvores e construções e limitado à borda do mapa; se o voo terminar sobre terreno bloqueado, pousa no ponto caminhável mais próximo. Durante o voo o mech fica imune (nenhum dano, atordoamento, lentidão ou empurrão, e os Kaijus trocam de alvo) e não faz ataques básicos; o que ataca a partir do próprio mech (Ciclone de Plasma, pulsos do Grito de Desafio, golpes do Sinalizador nível III, Salva de Mísseis) pausa e retoma no pouso com o tempo que restava. O que já está no campo (zonas, armadilhas, Mini Torreta, Sinalizador fincado no chão), os bônus do Sinalizador e o raio do protocolo Salva Orbital continuam. Outras habilidades só disparam se pressionadas nos últimos 0,4s do voo, e ordens de movimento ou ataque clicadas no ar esperam o pouso. Recarga fixa de 10s e voo de 0,8s; a velocidade acompanha a velocidade normal do mech (módulos e sinergias de velocidade contam só por ela), sem aprimoramentos, e ela não aciona efeitos de conjuração de itens ou protocolos. Bots só a usam para escapar (retirada para a Base, sair de telegrafias/ameaças e fugir de corpo a corpo).
- **Torres Nível 3 Ramificadas:** quando uma estrutura chega ao nível 3, dois botões pequenos (**A** e **B**) aparecem sobre ela: passe o cursor para ler o que cada especialização faz e clique para escolher uma, de graça e em definitivo. Com o **MÁX** ligado, a escolha é automática ao construir ou evoluir até o nível 3: a especialização menos usada entre as suas construções daquele tipo e as da equipe (ex.: *Canhão Railgun* vs *Sniper Anti-Titã*, *Mísseis Napalm* vs *Morteiro EMP*, *Zero Nitrogênio* vs *Ruptura Tática*, *Subestação Tática* vs *Refinaria*).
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
node tools/models/build-mage-model.mjs      # gera assets/models/mage.glb (modelo 3D animado) e mage-viewer.html; idem build-warrior-model.mjs e build-archer-model.mjs (--check mede se braços e arma atravessam o corpo e se algo afunda no chão)
node tools/models/render-skin.mjs [mech]    # renderiza os modelos 3D nas skins do jogo (o porte de cada mech é o SIZE do script): src/<mech>-skin.js e assets/models/<mech>-sheet.png (usa Chrome ou Edge headless e precisa de internet para o three.js)
node tools/models/build-torre-balistica-model.mjs   # modelos 3D animados das defesas aliadas: torre-balistica, bateria-misseis, torre-criogenica, usina-energia, bateria-costeira, base-defesa, mech-patrulha, mech-artilheiro, mini-torreta (--check mede o que atravessa o quê, inclusive nos destroços, e o ponto mais baixo)
node tools/models/render-kaiju.mjs [kaiju]    # o mesmo para os chefes (warlord, necromancer, stormcaller, ravager, siegebreaker, agora-fudeo) e os kaijus comuns (rastejante, celeris, couracado, acido-spitter, demolidor, simbionte, portador-dourado) e o Sub-Alfa (tenente); modelos gerados por build-<kaiju>-model.mjs: src/<kaiju>-skin.js e assets/models/<kaiju>-sheet.png
node tools/models/build-agora-fudeo-model.mjs   # o chefe final (id tyrant no jogo): adapta a malha de tools/models/agora-fudeo-source.glb.gz sem as lâminas dos ombros e com mais tentáculos, e usa o esqueleto e as animações de tools/models/tyrant-rig.mjs, com as luzes mudando de cor da cauda à boca e os tentáculos se enrolando e disparando retos no especial, e uma morte em que essa carga sai do controle, explode e apaga
node tools/models/render-defense.mjs [modelo]   # renderiza as defesas aliadas (construções, bateria costeira, base e mechs de rota): src/<modelo>-skin.js e assets/models/<modelo>-sheet.png
node tools/tests.mjs                        # testes unitários e de regressão (IA, pathing, combate, kits, chefes, economia e comandos)
node tools/check.mjs                        # rode antes de cada commit: testes unitários, validação de rotas/construções/baterias e balanceamento (--fast pula o balanceamento, que simula por alguns minutos quando o jogo mudou)
node tools/balance.mjs --save               # depois de uma mudança intencional de balanceamento: salva a nova referência em tools/balance-baseline.json
node tools/sim.mjs --quick                  # simulação headless de balanceamento (.verify/artifacts/)
node tools/sim.mjs --hero mage --players 3 --difficulty hard --map orla --seeds 4 --waves 20
node tools/sim.mjs --mode bossFight --party warrior,mage,archer --difficulty normal --quick   # só as ondas de chefe
node tools/sim.mjs --party warrior,mage,archer --quick   # party mista (um assento por herói)
node tools/sim.mjs --hero warrior --quick --compare .verify/artifacts/balance-report-ANTERIOR.json
node server/test-clients.mjs                # testes do servidor co-op
```

Flags da simulação: `--hero`, `--loadout`, `--party`, `--strategy`, `--seeds`, `--waves`, `--players`, `--difficulty`, `--mode`, `--map`, `--workers`, `--profile`, `--set path=valor`, `--full-json` (mantém o log bruto de cada run no JSON) e `--compare relatorio.json` (imprime deltas de ondas, mortes, DPS e flags). Sem `--strategy`, o sweep roda as estratégias padrão (`carry`, `turtle`, `economy`, `idle`; `keepRush` e `balanced` só com `--strategy`); `--players 5` ou `6` usa os cenários extras de `CONFIG.sim.extraScenarios`. O relatório sinaliza lutas de chefe com mediana abaixo de 20 s e taxa de vitórias fora da faixa de cada dificuldade (faixas só do modo Normal), e o `--compare` só compara cenários do mesmo modo. O JSON traz `config` na raiz e, por cenário, só os agregados; `--full-json` adiciona `runs`.

```
assets/         modelos 3D em assets/models/ (usados só por models.html) e áudio CC0 em assets/audio/ (sfx/, music/, ambient/, CREDITS.md)
models.html     página MODELOS 3D: lista de todos os modelos e o visualizador do escolhido
src/scenes/     menu, lobby, loading, game, HUD, wiki, game over, editor de mapa
src/entities/   mechs (heróis), kaijus, chefes, aliados, defesas, baterias, base, projéteis
src/heroes/     kits de habilidades dos 3 mechs
src/systems/    ondas, eventos, pathing, terreno 2D, combate, economia, módulos, relíquias, rede
src/sim/        bot de simulação e relatórios
server/         servidor co-op (WebSocket + salas)
tools/          gerador de pixel art 2.5D (tools/pixelart/build.mjs), modelos 3D e suas folhas de sprites (tools/models/, base comum em mech-kit.mjs, e em defense-kit.mjs a das defesas aliadas; a skill `image-to-3d-model` cria novos a partir de imagens) e CLI da simulação
```
