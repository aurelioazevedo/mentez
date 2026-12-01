# Mentez — regras do repositório

- Responder e relatar sempre em português do Brasil.
- **Manual sempre atualizado:** toda mudança de funcionalidade, tela, menu ou caminho deve atualizar o artigo correspondente em `app/manual/*.md` (e a data `atualizado:`). Funcionalidade nova sem artigo → criar o arquivo. Regras de formato em `app/manual/LEIA-ME.md`. O Zelo (ajuda no sistema e atendimento ao paciente) responde com base nesses arquivos.
- Ramos: `dev` = ambiente de testes; `main` = produção (publicar só com aprovação).
- **Apresentação comercial sempre atualizada:** https://claude.ai/artifact/VTUrvjVbCidXXDGL4pbdBg (deck do time comercial). Ao mudar planos, preços ou módulos, atualizar os slides afetados. Os valores reais vêm do sistema (Painel → Planos), lidos em produção pela rota `/api/site` (`Billing.publicInfo()`), nunca do HTML estático do site.
