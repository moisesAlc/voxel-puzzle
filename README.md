# Voxel Puzzle v0.1.0

POC Three.js: 576 voxels, cinco slots, coletores automáticos, rotação, dicas e reinício. Regras interpretadas da referência. Requer acesso à CDN jsDelivr.

## Executar localmente

`python3 -m http.server 8000` e abra http://localhost:8000.

## Publicar

Com GitHub CLI autenticado, execute na pasta do projeto:

```sh
git init -b main
git add .
git commit -m 'feat: initial voxel puzzle'
gh repo create moisesAlc/voxel-puzzle --public --source=. --remote=origin --push
gh api --method POST repos/moisesAlc/voxel-puzzle/pages -f 'source[branch]=main' -f 'source[path]=/'
```

URL esperada: https://moisesalc.github.io/voxel-puzzle/ após publicação.
