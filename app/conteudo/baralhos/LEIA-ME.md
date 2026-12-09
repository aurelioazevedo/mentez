# Baralhos terapêuticos (Jogos → Baralhos)

Cada arquivo `.md` desta pasta vira um jogo em **Jogos**, no grupo “Baralhos terapêuticos”.
O sistema lê os arquivos ao iniciar: para mudar uma carta, edite o arquivo e publique.

Conteúdo **original da Mentez**. Não copiar textos de baralhos, livros ou materiais de terceiros.

## Formato

```
---
id: emocoes              # identificador único (letras minúsculas e hífen)
titulo: Baralho das Emoções
emoji: 🎭
idade_min: 12            # idade mínima indicada
idade_max: 99            # 99 = adultos sem limite
objetivo: frase curta
como: como usar na sessão
observar: o que observar
---

## Nome da categoria
- Texto da carta
- Outra carta
```

- `##` abre uma categoria; cada `- ` é uma carta (uma linha só).
- Linhas fora de categoria e comentários são ignorados.
