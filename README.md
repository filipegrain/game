# Litoral Defense

Jogo top-down 2D em pixel art de defesa costeira inspirado em *Pacific Rim* (Mechs vs Kaijus), construído com Phaser 4. Escolha seu Jaeger Mech (**Titã Brasa**, **Trovão Azul**, **Falcão Costeiro** ou **Forja Naval**), cada um com 3 habilidades e 1 suprema fixas (mais a habilidade nativa **Mochila a Jato** em **D**), e defenda a **Base de Defesa** contra 30 ondas de kaijus emergindo do mar em três rotas (com opção de continuar no **Modo Infinito** após vencer). A onda 30 traz o kaiju chefe final (**Leviatã Alfa**). Você vence ao derrotá-lo e perde se a Base cair. Até 6 jogadores podem jogar juntos online ou com bots aliados, cada um com sua cor de assento.

Não há arquivos externos de imagem ou som: toda a pixel art 2.5D (personagens e kaijus em 64×64→128×128, torretas em 32×32→64×64, chefes em 96×96→192×192 e o Leviatã Alfa em 128×128→256×256 com animação em 8 direções, além de estruturas, coqueiros e prédios costeiros) é gerada pelo script em `tools/pixelart/build.mjs` e embutida em base64, e todos os efeitos sonoros são sintetizados via WebAudio. Por isso o jogo roda direto de um arquivo local.

## Como Jogar

Abra `index.html` no navegador. O Phaser 4 carrega via CDN (requer conexão à internet). Se o navegador bloquear arquivos locais (`file://`), sirva a pasta localmente:

```sh
python -m http.server   # depois abra http://localhost:8000
```

No menu (**LITORAL DEFENSE**), escolha um Mech para ver suas 3 habilidades e 1 suprema (a grade continua 3+1; a Mochila a Jato é nativa, fixa em **D**), e pressione **Enter** ou **JOGAR** para abrir o lobby:

- **INICIAR** (ou **Enter**) começa a partida. Sozinho, roda no modo solo.
- **DIFICULDADE** alterna entre **Normal** e **Difícil**.
- **MAPA** alterna entre **Orla Atlântica**, **Porto Industrial** (píeres estreitos e pontes) e **Baía Aberta** (terreno amplo para labirintos de torres).
- **AMEAÇA** permite ativar/desativar Protocolos de Ameaça (mutadores como *Base Vulnerável*, *Maré Frenética*, *Economia de Guerra*, *Temporada de Chefes* e *Surto de Elites*), multiplicando a pontuação.
- **DESAFIO DIÁRIO** gera uma partida determinística diária com mapa, dificuldade e mutadores sorteados pela data.
- **MEDALHAS & SKINS** no menu principal acompanham conquistas permanentes e liberam skins para os Jaegers.
- **+ ADICIONAR BOT** adiciona até 5 bots aliados na equipe, permitindo configurar o Mech (**TROCAR MECH**) e estilo de jogo (**ESTILO**).
- **Co-op Online**: digite seu nome e clique em **CRIAR SALA** ou digite um código e clique em **ENTRAR**.

## Controles

| Entrada | Ação |
|---|---|
| Botão direito | Mover o Mech ou atacar o kaiju clicado |
| A + clique esquerdo | Atacar-mover |
| S | Parar |
| Q / W / E / R | Habilidades (R é a Suprema). Habilidades miradas: pressione a tecla e clique com o botão esquerdo. |
| D | Mochila a Jato (nativa): decola e voa até o cursor por 2s, ignorando o terreno; recarga fixa de 10s. |
| Espaço | Travar ou destravar a câmera no Mech. Destravada, mova pelas bordas da tela, arraste com o botão do meio ou clique no minimapa. |
| Roda do mouse | Zoom (sobre o cursor) |
| V, 1–4 | Menu de construção: Torre Balística / Bateria de Mísseis / Torre Criogênica / Usina de Energia |
| Clique esquerdo | Selecionar estrutura ou Base de Defesa (evoluir/vender), ou inspecionar unidade |
| U | Evoluir a Base de Defesa |
| P / Esc | Pausar · **M** silencia |
| Botão de tela cheia (canto superior direito) | Entrar / sair da tela cheia — sempre visível no menu, no lobby, durante a partida e na tela de fim de jogo |

As teclas (exceto Q/W/E/R e D) podem ser reconfiguradas em **CONTROLES** no menu ou na tela de pausa.

## Mecânicas

- **Ondas:** cada nova onda começa 8 s após a anterior ser eliminada. **PULAR** inicia imediatamente pagando créditos bônus; **AUTO** pula automaticamente. A cada 5 ondas surge um Kaiju Chefe (Maremoto, Abissal, Trovoada, Tubarão-Titã ou Quebra-Mar), e na onda 30 chega o **Leviatã Alfa**.
- **Elites e Sub-Alfas:** a partir da onda 8, kaijus podem surgir como elites (**Acelerado**, **Blindado**, **Parasita**, **Volátil**). A partir da onda 11, ondas sem chefe trazem um kaiju **Sub-Alfa** liderando uma rota.
- **Modificadores de Onda:** a partir da onda 6, ondas periódicas ganham modificadores (**Frenesi**, **Carapaça**, **Enxame**).
- **Rotas e Defesas:** cada rota possui Baterias Costeiras e Mechs aliados (Mech de Patrulha e Mech Artilheiro) que avançam a partir da Base. Enquanto qualquer Bateria Costeira estiver de pé, a Base de Defesa fica protegida por um escudo. Evoluir a Base também fortalece mechs aliados, baterias costeiras e torres construídas.
- **Créditos:** obtidos passivamente, por abates, recompensas de onda e **Usinas de Energia**. Você gasta em torres de defesa, melhorias, evoluções da Base e sorteios de módulos.
- **Módulos, Sinergias e Protocolos:** ao limpar cada onda seu Mech sobe de nível e escolhe 1 módulo de melhoria; combinar pares específicos no Nível 2+ ativa **Sinergias** automáticas. Ao derrotar chefes, você escolhe 1 **Protocolo de Chefe** (relíquia permanente na partida). A cada 5 níveis também aprimora uma habilidade até o Tier III. Não há mana, apenas recargas.
- **Mochila a Jato (nativa):** todos os mechs têm a tecla fixa **D**: o mech voa a 1,5× a sua velocidade normal por 2s na direção do cursor (fica suspenso se o cursor chegar perto), ignorando água, pedras, árvores e construções e limitado à borda do mapa; se o voo terminar sobre terreno bloqueado, pousa no ponto caminhável mais próximo. Fica alvo normal de ataques durante o voo, não pode atacar nem usar outras habilidades (somente presses dos últimos 0,4s do voo disparam ao pousar), e ordens de movimento clicadas no ar esperam o pouso. Atordoado, mantém a última direção. Recarga fixa de 10s e voo de 2s; a velocidade acompanha a velocidade normal do mech (módulos e sinergias de velocidade contam só por ela), sem aprimoramentos, e ela não aciona efeitos de conjuração de itens ou protocolos. Bots só a usam para escapar (retirada para a Base, sair de telegrafias/ameaças e fugir de corpo a corpo).
- **Torres Nível 3 Ramificadas:** ao evoluir uma estrutura do nível 2 para o 3, escolha entre duas especializações (ex.: *Canhão Railgun* vs *Sniper Anti-Titã*, *Mísseis Napalm* vs *Morteiro EMP*, *Zero Nitrogênio* vs *Ruptura Tática*, *Subestação Tática* vs *Refinaria*).
- **Combos Elementais:** combinar estados nos kaijus dispara reações automáticas: **Estilhaçar** (Congelado/Lento + Impacto), **Sobrecarga** (Vulnerável + Elétrico) e **Combustão** (Fogo + Tóxico).
- **Eventos de Mapa e Apostas de Onda:** eventos secundários (*Cápsula de Suprimentos*, *Portador Dourado*, *Bateria Sob Cerco*) surgem periodicamente nas rotas. Nos intervalos elegíveis, **APOSTA +120% CR** aumenta a horda da próxima onda em troca de créditos extras e módulo bônus.
- **Modo Infinito:** ao derrotar o Leviatã Alfa na onda 30, escolha entre encerrar com vitória ou continuar nas ondas 31+ com escalonamento contínuo.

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
node .claude/skills/verify-lane-reachability/scripts/check.mjs   # valida rotas e construções do mapa
node tools/sim.mjs --quick                  # simulação headless de balanceamento (.verify/artifacts/)
node server/test-clients.mjs                # testes do servidor co-op
```

```
src/scenes/     menu, lobby, loading, game, HUD, wiki, game over, editor de mapa
src/entities/   mechs (heróis), kaijus, chefes, aliados, defesas, baterias, base, projéteis
src/heroes/     kits de habilidades dos 4 mechs
src/systems/    ondas, eventos, pathing, terreno 2D, combate, economia, módulos, relíquias, meta, rede
src/sim/        bot de simulação e relatórios
server/         servidor co-op (WebSocket + salas)
tools/          gerador de pixel art 2.5D (tools/pixelart/build.mjs) e CLI da simulação
```
