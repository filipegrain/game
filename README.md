# Litoral Defense

Jogo top-down 2D em pixel art de defesa costeira inspirado em *Pacific Rim* (Mechs vs Kaijus), construído com Phaser 4. Escolha seu Jaeger Mech (**Titã Brasa**, **Trovão Azul** ou **Falcão Costeiro**), selecione 3 habilidades e 1 suprema, e defenda a **Base de Defesa** na **Orla Atlântica** contra 30 ondas de kaijus emergindo do mar em três rotas. A onda 30 traz o kaiju chefe final (**Leviatã Alfa**). Você vence ao derrotá-lo e perde se a Base cair. Até 3 jogadores podem jogar juntos online ou com bots aliados.

Não há arquivos externos de imagem ou som: toda a pixel art 2D (personagens em 128×128, estruturas, coqueiros e prédios costeiros) é gerada pelo script em `tools/pixelart/build.mjs` e embutida em base64, e todos os efeitos sonoros são sintetizados via WebAudio. Por isso o jogo roda direto de um arquivo local.

## Como Jogar

Abra `index.html` no navegador. O Phaser 4 carrega via CDN (requer conexão à internet). Se o navegador bloquear arquivos locais (`file://`), sirva a pasta localmente:

```sh
python -m http.server   # depois abra http://localhost:8000
```

No menu (**LITORAL DEFENSE**), escolha um Mech, 3 habilidades regulares e 1 suprema (ou **ALEATÓRIO**), e pressione **Enter** ou **JOGAR** para abrir o lobby:

- **INICIAR** (ou **Enter**) começa a partida. Sozinho, roda no modo solo.
- **DIFICULDADE** alterna entre **Normal** e **Difícil**.
- **MAPA** seleciona o mapa **Orla Atlântica** (cidade litorânea brasileira com oceano ao norte, três fendas abissais nas praias, calçadão, avenidas urbanas e a Base de Defesa ao sul).
- **+ ADICIONAR BOT** adiciona até 2 bots aliados na equipe, permitindo configurar o Mech, habilidades (**MECH E HABS**) e estilo de jogo (**ESTILO**).
- **Co-op Online**: digite seu nome e clique em **CRIAR SALA** ou digite um código e clique em **ENTRAR**.

## Controles

| Entrada | Ação |
|---|---|
| Botão direito | Mover o Mech ou atacar o kaiju clicado |
| A + clique esquerdo | Atacar-mover |
| S | Parar |
| Q / W / E / R | Habilidades (R é a Suprema). Habilidades miradas: pressione a tecla e clique com o botão esquerdo. |
| Espaço | Travar ou destravar a câmera no Mech. Destravada, mova pelas bordas da tela, arraste com o botão do meio ou clique no minimapa. |
| Roda do mouse | Zoom (sobre o cursor) |
| V, 1–4 | Menu de construção: Torre Balística / Bateria de Mísseis / Torre Criogênica / Usina de Energia |
| Clique esquerdo | Selecionar estrutura ou Base de Defesa (evoluir/vender), ou inspecionar unidade |
| U | Evoluir a Base de Defesa |
| P / Esc | Pausar · **M** silencia |

As teclas (exceto Q/W/E/R) podem ser reconfiguradas em **CONTROLES** no menu ou na tela de pausa.

## Mecânicas

- **Ondas:** cada nova onda começa 8 s após a anterior ser eliminada. **PULAR** inicia imediatamente pagando créditos bônus; **AUTO** pula automaticamente. A cada 5 ondas surge um Kaiju Chefe (Maremoto, Abissal, Trovoada, Tubarão-Titã ou Quebra-Mar), e na onda 30 chega o **Leviatã Alfa**.
- **Elites e Sub-Alfas:** a partir da onda 8, kaijus podem surgir como elites (**Acelerado**, **Blindado**, **Parasita**, **Volátil**). A partir da onda 11, ondas sem chefe trazem um kaiju **Sub-Alfa** liderando uma rota.
- **Modificadores de Onda:** a partir da onda 6, ondas periódicas ganham modificadores (**Frenesi**, **Carapaça**, **Enxame**).
- **Rotas e Defesas:** cada rota possui Baterias Costeiras e Mechs aliados (Mech de Patrulha e Mech Artilheiro) que avançam a partir da Base. Enquanto qualquer Bateria Costeira estiver de pé, a Base de Defesa fica protegida por um escudo. Evoluir a Base também fortalece mechs aliados, baterias costeiras e torres construídas.
- **Créditos:** obtidos passivamente, por abates, recompensas de onda e **Usinas de Energia**. Você gasta em torres de defesa, melhorias, evoluções da Base e sorteios de módulos.
- **Módulos e Aprimoramentos:** ao limpar cada onda seu Mech sobe de nível e escolhe 1 módulo de melhoria; a cada 5 níveis também aprimora uma habilidade até o Tier III. Não há mana, apenas recargas.

## Co-op Online

Requer Node 22+. Sem dependências externas.

1. Inicie o servidor: `node server/server.mjs` (porta padrão `8080`).
2. Opcionalmente compartilhe via túnel (ex.: `cloudflared tunnel --url http://localhost:8080`).
3. Todos abrem o link, clicam em **JOGAR**, digitam o nome, o anfitrião cria a sala e compartilha o código de 4 letras, todos marcam **PRONTO** e o anfitrião clica em **INICIAR**.

Opções do servidor: `--port N` e `--grace S`.

## Desenvolvimento

JavaScript puro sem etapa de build. Os scripts carregam em ordem em `index.html`. Todos os números de balanceamento estão em `src/config.js` (veja `CLAUDE.md` para a arquitetura).

```sh
node tools/pixelart/build.mjs               # regenera src/sprites.js e src/world-sprites.js (pixel art 2D)
node .claude/skills/verify-lane-reachability/scripts/check.mjs   # valida rotas e construções do mapa
node tools/sim.mjs --quick                  # simulação headless de balanceamento (.verify/artifacts/)
node server/test-clients.mjs                # testes do servidor co-op
```

```
src/scenes/     menu, lobby, loading, game, HUD, wiki, game over, editor de mapa
src/entities/   mechs (heróis), kaijus, chefes, aliados, defesas, baterias, base, projéteis
src/heroes/     kits de habilidades dos 3 mechs
src/systems/    ondas, pathing, terreno pixel art 2D, combate, economia, módulos, rede
src/sim/        bot de simulação e relatórios
server/         servidor co-op (WebSocket + salas)
tools/          gerador de pixel art 2D (tools/pixelart/build.mjs) e CLI da simulação
```
