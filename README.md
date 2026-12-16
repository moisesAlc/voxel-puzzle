# Voxel Puzzle

Puzzle 3D em Three.js: um modelo feito de cubinhos coloridos (voxels) precisa ser desmontado por coletores de cor. Jogue em https://moisesalc.github.io/voxel-puzzle/.

## Como se joga

- Gire o modelo (arrastando ou com **Girar**) para ver quais cores estão expostas.
- Escolha um coletor de uma cor exposta. Ele ocupa um dos cinco espaços e recolhe automaticamente os cubos expostos daquela cor até completar a capacidade.
- Um coletor cheio libera o espaço. Se os espaços lotarem com coletores cujas cores não estão expostas, a partida trava e é preciso reiniciar.
- **Dica** sugere uma cor; **Reiniciar** recomeça a fase.

## Conteúdo

- **Campanha:** treinamento guiado e 10 fases (Coração, Croissant, Maçã, Morango, Melancia, Cogumelo, Bolo, Hambúrguer, Patinho, Ursinho). As fases são liberadas em sequência; o modo livre, nas configurações, libera todas para testes.
- **Laboratório de Gameplay:** variantes experimentais (Coração e micro-puzzles estratégicos em cubo), com seed, número de espaços, mecânica e perfil de dificuldade configuráveis. Os cubos são gerados e certificados como solucionáveis num Web Worker.
- Progresso, partidas e preferências de áudio e vibração ficam salvos no navegador.

## Estrutura

| Caminho | Conteúdo |
| --- | --- |
| `index.html`, `game.js` | Página e jogo (renderização, interface, campanha e Laboratório) |
| `src/` | Lógica pura em módulos ES: visibilidade dos voxels, coleta, solucionabilidade, geradores, simulador, agentes e análises |
| `models/` | Modelos das fases em JSON |
| `assets/` | Miniaturas, música e efeitos sonoros |
| `tests/` | `*.test.mjs` são testes; `*-run.mjs`, `*-report.mjs` e `*-summary.mjs` são experimentos rodados nos workflows |
| `docs/` | Notas de projeto de cada etapa (GP-xx) |
| `scripts/` | Chave de cache e geração de miniaturas |

## Desenvolvimento

Requer Node 22 ou mais recente. Não há dependências para rodar o jogo nem os testes; o Three.js vem da CDN jsDelivr.

```sh
npm run serve        # http://localhost:8000
npm test             # todos os testes
```

O jogo precisa de um navegador com WebGL.

### Teste no navegador

`tests/e2e/browser.e2e.mjs` abre o jogo num Chromium headless com WebGL por software e verifica que a cena é desenhada sem erros, que cada módulo carrega uma vez com a chave de cache atual, que escolher um coletor recolhe cubos e que o Laboratório gera um cubo no worker. Roda no CI a cada push e pull request; os prints de cada teste ficam nos artefatos do workflow **Browser smoke test**.

Para rodar localmente:

```sh
npm install --no-save playwright@1.56.1 three@0.180.0
npx playwright install chromium
npm run test:e2e
```

### Chave de cache

O GitHub Pages guarda arquivos em cache por cerca de 10 minutos. Para que o navegador baixe a versão nova depois de um deploy, o `index.html` carrega `game.js?v=CHAVE` e traz um import map que aponta cada módulo de `src/` para `?v=CHAVE`. A chave é um hash do código.

Depois de alterar `game.js` ou qualquer arquivo de `src/`, rode:

```sh
npm run cache-key
```

Não coloque `?v=` nos imports dentro do código: isso faria o navegador carregar o mesmo módulo duas vezes. O CI falha se a chave estiver desatualizada ou se algum import tiver chave própria.

## Publicação

Cada push em `main` publica o site pelo GitHub Pages. Os workflows **All tests** (chave de cache e testes unitários) e **Browser smoke test** rodam em cada push e pull request; os demais workflows rodam experimentos específicos quando os arquivos deles mudam.
