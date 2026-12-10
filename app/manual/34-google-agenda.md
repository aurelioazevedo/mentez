---
titulo: Google Agenda
resumo: Como conectar a Google Agenda, para onde vão as sessões, o aviso de horário ocupado, reconectar, trocar de conta e desconectar.
icone: calendar
ordem: 34
publico: equipe
atualizado: 2026-12-10
palavras: google agenda, autorizar sessão, bloquear horário ocupado, conflito de horário, google calendar, conectar google, reconectar, agenda sessões, livre ocupado, horário ocupado, trocar conta google, desconectar google, meet, ical, privacidade google
---
# Google Agenda

## O que é
Liga a agenda da Mentez à conta Google de cada profissional. As sessões dos pacientes aparecem sozinhas no Google Agenda, inclusive as marcadas pela recepção, e a Mentez avisa quando um horário bate com um compromisso seu. Cada profissional conecta a própria conta; ninguém da clínica vê a agenda pessoal de outra pessoa.

## Conectar
1. Abra [Conta](/conta#google) e, no cartão **Google Agenda**, clique em **Conectar minha Google Agenda**.
2. Escolha a conta Google e marque **todas as caixas** de permissão na tela do Google.
3. Pronto: a Mentez cria na sua conta Google a agenda **“<nome do sistema> · Sessões”** e envia para ela as próximas sessões.

A agenda “· Sessões” aparece na lista de agendas do Google, com cor própria. Ela é só das sessões: não apague nem edite os eventos por lá; mude a sessão pela Mentez.

## Horário ocupado
Para não marcar sessão em cima de um compromisso pessoal, a Mentez consulta só se o horário está **livre ou ocupado** na sua agenda principal do Google. Ela não lê títulos, participantes nem detalhes. Ao marcar ou remarcar uma sessão num horário ocupado, antes de salvar aparece a pergunta **“Conflito com a Agenda Google — deseja agendar assim mesmo?”**: escolha **Agendar assim mesmo** ou **Cancelar** para trocar o horário. O agendamento online e o Zelo também deixam de oferecer esses horários. Compromissos marcados como “Disponível” no Google não bloqueiam.

**Quando outra pessoa marca por cima** (recepção, outra profissional), vale a sua escolha em Preferências:
- **Só avisar** (padrão): a sessão é marcada e aparece o aviso.
- **Bloquear**: ninguém marca nesse horário; você mesma(o) ainda pode marcar.
- **Pedir minha autorização**: a sessão fica **aguardando autorização** (borda tracejada na agenda). Você recebe um aviso no celular (notificação e WhatsApp, se configurado) com o link. Abra a sessão e toque em **Autorizar** ou **Recusar** — ou use o botão direito sobre ela na agenda. Enquanto aguarda, a sessão não vai para o Google e o paciente não recebe aviso nem lembrete. Ao autorizar, ela vai para o Google e o paciente é avisado (se quem marcou pediu). Ao recusar, a sessão é cancelada. Quem marcou é avisado nos dois casos.
Quando é você que marca na sua própria agenda, só aparece o aviso.

## Preferências
- **Título dos eventos:** iniciais (padrão), primeiro nome ou nome completo do paciente.
- **Google Meet:** cria o link do Meet sozinho para sessões on-line sem link.
- **Quando outra pessoa marcar num horário ocupado:** só avisar, bloquear ou pedir sua autorização (veja “Horário ocupado”).
- **Sincronizar próximas sessões agora:** reenvia tudo, útil depois de um erro.

## Aviso “A conexão com o Google ficou mais restrita”
Quem conectou antes da mudança vê esse aviso no cartão. Clique em **Reconectar agora**: as sessões futuras saem da agenda antiga e passam para a agenda “· Sessões”.

## Trocar de conta ou desconectar
- **Trocar conta Google:** abre a tela do Google para escolher outra conta; as sessões futuras saem da conta anterior.
- **Desconectar:** tira as sessões futuras do Google e apaga a autorização. Você também pode remover o acesso em myaccount.google.com/permissions.
- **Acesso expirou:** aparece o aviso para conectar de novo. As mudanças ficam guardadas e são enviadas ao reconectar.

## Privacidade
Vão para o Google só data, horário, duração, modalidade, link da sessão on-line e o identificador escolhido do paciente. Nada clínico, telefone ou CPF. Os eventos são privados. Os dados do Google não são vendidos, não são usados para publicidade nem para treinar inteligência artificial. Veja a [política de privacidade](https://app.mentez.com.br/privacidade#google).

## Para a administração da clínica
[Configurações → Google Agenda](/configuracoes/google) mostra quem conectou e quem tem erro. Com a conexão da Mentez não há nada a configurar. Com credencial própria do Google Cloud, os escopos a cadastrar aparecem na própria tela.

## Para a equipe da Mentez
No Painel, em **Google → Permissões pedidas pela Google Agenda**, fica a chave entre os escopos antigos e os **escopos mínimos** (agenda criada pelo app + livre/ocupado). Ligue os mínimos na produção só depois que o Google aprovar a verificação. No ambiente de testes eles já ficam ligados.

A mesma credencial do Google serve para as clínicas enviarem e-mails aos pacientes pela conta Google delas (Configurações → Lembretes → **Conectar com Google**). Para isso, no Google Cloud ative a **Gmail API** e inclua o escopo **gmail.send** na tela de consentimento e no pedido de verificação.
