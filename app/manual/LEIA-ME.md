# Manual da Mentez (base de conhecimento)

Cada arquivo `NN-nome.md` é um artigo da Ajuda (`/ajuda/nome`). O número define a ordem.
O Zelo (ajuda dentro do sistema e atendimento ao paciente) responde com base nestes arquivos:
a busca escolhe só os trechos (`## seções`) ligados à pergunta, por isso cada seção deve fazer sentido sozinha.

## Regra: manual sempre atualizado
Toda mudança de funcionalidade, tela, menu ou caminho deve vir com a atualização do artigo do módulo
(e da data em `atualizado:`). Funcionalidade nova sem artigo → crie um arquivo novo.

## Cabeçalho
```
---
titulo: Nome do módulo
resumo: Uma frase (aparece no card e na busca)
icone: calendar | users | wallet | bot | ...
ordem: 2
publico: equipe | paciente
atualizado: AAAA-MM-DD
palavras: sinônimos e termos que as pessoas usam para buscar
---
```
## Estilo
- Português do Brasil, frases curtas, passo a passo numerado.
- Botões e menus em **negrito**; links internos no formato [Nome](/caminho).
- Nunca inclua dados de pacientes reais.
