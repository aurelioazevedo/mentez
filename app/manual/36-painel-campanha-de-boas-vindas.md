---
titulo: Painel da Mentez — campanha de boas-vindas por e-mail
resumo: E-mails automáticos que acompanham a clínica nova nos 14 dias de teste e, depois que ela assina, o convite do Indique e ganhe com as regras de desconto atuais.
icone: megaphone
ordem: 36
publico: equipe
atualizado: 2026-12-10
palavras: painel, marketing, campanha, e-mail, boas-vindas, onboarding, teste grátis, 14 dias, dicas, régua de e-mails, indique e ganhe, indicação, desconto, descadastro, não quero mais receber, canais de ajuda
---

# Painel da Mentez — campanha de boas-vindas por e-mail

## Onde fica
Painel da Mentez → **Marketing → Campanha de boas-vindas** (`/campanha`). Só o papel **Administrador** da equipe Mentez acessa.
Os e-mails saem pelo e-mail da Mentez configurado em **Integrações → WhatsApp e e-mail**, com o remetente de **Campanhas** (por exemplo, `ola@mentez.com.br`). Sem essa configuração, nada é enviado e a página mostra um aviso.

## O que a campanha envia
- **Sequência do teste grátis**: e-mails com o visual da Mentez nos dias 0, 1, 3, 5, 7, 10, 12 e 14 contados do cadastro da clínica. Mostram como usar a agenda, os pacientes, o prontuário, os lembretes no WhatsApp, o financeiro, a teleconsulta e os jogos, sempre com os canais de ajuda.
- Os e-mails dos dias 12 e 14 lembram o fim do teste. Eles estão marcados como **Só para quem ainda não assinou** e não saem para quem já assinou.
- **Indique e ganhe**: alguns dias depois do 1º pagamento (2 dias, por padrão), os administradores da clínica recebem o convite com o link de indicação da clínica e as regras de desconto.

## Regras de desconto sempre atualizadas
O texto do convite usa `{regras_indicacao}`. Na hora do envio, o sistema lê as regras de **Planos e cobrança → Indicações**: as faixas de desconto, o desconto máximo, a duração (enquanto a indicada pagar, ou por N meses) e os dias a mais de teste para quem for indicado.
Mudou as faixas? Os próximos convites já saem com as regras novas. A página da campanha mostra o texto das regras como está hoje.
Se o programa de indicação estiver desligado, o convite não sai.

## Quem recebe
- **Administradores da clínica** (padrão) ou **todos os usuários ativos**, conforme escolhido na Configuração. O convite de indicação vai só para os administradores.
- Cada e-mail sai **uma única vez** para cada pessoa. Se um envio der erro, ele é tentado de novo a cada hora enquanto estiver no prazo.
- Um e-mail atrasado mais de 2 dias não sai mais. Por isso, ligar a campanha não manda dicas antigas para clínicas antigas.
- Os envios saem das 8h às 20h (horário de Brasília), conferidos a cada hora.

## Editar os textos
- Cada e-mail tem dia, assunto, texto, botão (texto e link) e as opções **Ativo** e **Só para quem ainda não assinou**.
- Para remover um e-mail, apague o assunto ou o texto e salve. Para criar um, use **+ Adicionar e-mail** no fim da lista.
- **Canais de ajuda** é o bloco que entra no lugar de `{canais}`: o Zelo, a central de ajuda, o chamado para a equipe Mentez e o e-mail de contato.
- Variáveis: `{nome}` (primeiro nome), `{clinica}`, `{link}` (endereço da clínica), `{dias_teste}`, `{dias_restantes}`, `{fim_teste}`, `{contato}`, `{canais}`, `{link_indicacao}`, `{regras_indicacao}` e `{mensagem_indicacao}`.
- **Restaurar textos padrão** volta todos os textos ao modelo da Mentez.

## Prévia e teste
- **Clínica usada na prévia e no teste** fica no alto da página. Ao trocar a clínica, a página recarrega e a prévia e o teste passam a usar os dados dela.
- **Ver prévia** abre o e-mail pronto, com os dados dessa clínica.
- **Enviar teste para mim** manda o e-mail para o seu e-mail do Painel, com os dados da clínica escolhida em **Clínica usada na prévia e no teste**.
- A prévia e o teste usam os textos salvos: salve antes de testar uma mudança.

## Descadastro
Todo e-mail tem no rodapé o link **Não quero mais receber estas dicas** e o cancelamento de um clique do Gmail e do Outlook. Quem se descadastra não recebe mais a campanha. Avisos da conta, como senha e cobrança, continuam chegando.
O total de descadastrados aparece no topo da página.

## Acompanhar
No topo da página ficam a situação da campanha, os e-mails enviados nos últimos 30 dias, as clínicas acompanhadas, os envios com erro e os descadastrados.
**Últimos envios** lista cada e-mail com a clínica, o destinatário, a data e a situação. Passe o mouse sobre **Erro** para ver o motivo.
