---
titulo: Zelo, o atendente virtual
resumo: Como ligar e configurar o Zelo no WhatsApp, no site e no portal; o que ele faz, quando transfere para a equipe e o Painel do Zelo.
icone: bot
ordem: 9
publico: equipe
atualizado: 2026-12-10
palavras: zelo, atendente virtual, ia, robô, chatbot, inteligência artificial, whatsapp, agendar automático, transferir, humano, simulador, provedor, chave api, claude, groq, painel do zelo, conversas, chat do site, valor social, gratuito, desconto, recibo
---
# Zelo, o atendente virtual

O Zelo conversa com pacientes e interessados pelo WhatsApp (e pelo chat do site e do perfil no Bem-Estar Mental) de forma acolhedora e humana. Ele mostra horários livres, agenda, remarca e cancela dentro das regras da clínica, tira dúvidas e transfere para a equipe quando precisa.

## Ligar
1. [Configurações → Atendente virtual (IA)](/configuracoes/agente).
2. Escolha o **provedor principal** e o **de reserva** (Claude, OpenAI, Gemini, Groq, DeepSeek, OpenRouter ou Mistral) e cole as chaves de API. O de reserva entra quando o principal falha ou atinge o limite.
3. Escreva as **informações da clínica** que ele pode usar (valores, endereço, convênios, políticas).
4. Ajuste as regras: antecedência mínima, prazo para cancelar, horizonte de dias, duração.
5. Teste no **simulador** e, quando estiver bom, marque **Ligado** e salve.

## O que o Zelo faz
- Oferece 2 ou 3 horários livres da escala e agenda (pede o nome completo digitado antes de cadastrar quem é novo).
- Remarca e cancela respeitando os prazos; coloca na lista de espera.
- Entende mensagens de voz (áudio).
- Envia Pix de valores em aberto, se você permitir.
- Envia o **recibo em PDF** quando o paciente pede, se você permitir (Configurações → Atendente virtual → *Envia o recibo em PDF quando o paciente pedir*; vem desligado). Só manda recibos de pagamentos já registrados como pagos do próprio paciente; se o profissional já assinou o recibo digitalmente, vai o assinado. Nota fiscal, declaração ou recibo de outra pessoa continuam com a equipe.
- Depois do primeiro agendamento, envia os termos e o formulário de primeira consulta.
- Registra contatos novos no CRM (sem detalhes clínicos).
- Retoma com gentileza, uma única vez, quem viu horários e não marcou.
- Agenda para outra pessoa (cônjuge, familiar), com o nome completo de quem será atendido.

## Público de cada profissional
O Zelo respeita a faixa etária (crianças, adolescentes, adultos, pessoas idosas) e o gênero (homens e mulheres, somente mulheres, somente homens) que cada profissional atende, definidos em [Usuários](/usuarios) → o profissional → **Atendimento a pacientes**. Se a idade de quem vai ser atendido não está clara, ele pergunta antes de oferecer horários; se ninguém atende aquele público, explica e oferece falar com a equipe. Veja [Usuários e permissões](/ajuda/usuarios-e-permissoes).

## Valor social e atendimento gratuito
Por padrão o Zelo **nunca** oferece nem aceita valor social ou atendimento gratuito: se a pessoa pedir, ele diz que vai verificar e transfere para a equipe. O próprio sistema recusa o agendamento, mesmo que a IA tente.
Para liberar, o profissional marca em **Conta → Valores do atendimento** ([abrir](/conta#valores)): **O Zelo pode oferecer valor social** e/ou **O Zelo pode agendar atendimento voluntário**, com o valor social e o limite de vagas.
Com a opção ligada, o Zelo só oferece a quem pedir, só para novos pacientes e só enquanto houver vaga. O paciente fica marcado **para conferir** na ficha, e o aviso do agendamento mostra o tipo. Paciente que já existe não muda de valor pelo Zelo.

## Quando ele transfere para a equipe
Sinal de risco (sempre, com urgência), assunto clínico, pedido da pessoa, reclamação, financeiro complexo, documentos, menor de idade e qualquer coisa fora do que ele faz. A equipe recebe notificação; com o **atendimento humano pelo celular** ligado, os operadores recebem a conversa no WhatsApp e respondem por lá.
Quando alguém da equipe responde pelo celular do consultório, o Zelo pausa naquela conversa. Para devolver, use **Reativar** em [Atendimento](/atendimento).

## Chat no site e no portal
Com a opção **Atende também no chat do site** ligada, o Zelo aparece no site da clínica (Marketing → Site) e no perfil do Bem-Estar Mental. Pelo chat:
- Atende só contatos novos; quem já é paciente é convidado a seguir pelo WhatsApp, por segurança.
- Pede o WhatsApp antes de agendar, para lembretes e termos.

## Acompanhar
- [Atendimento](/atendimento): conversas, quem está com a equipe, assumir e reativar.
- [Painel do Zelo](/atendimento/painel): conversas, sessões marcadas, conversão, mensagens fora do horário, ações (voz, Pix, termos, formulários, retomadas), transferências por motivo e custo de IA.
- O resumo do **Seu dia** traz o que o Zelo fez nas últimas 24h.

## Boas práticas
- Mantenha as informações da clínica completas e atualizadas: é a base das respostas.
- Revise as conversas transferidas todos os dias.
- Use um provedor de reserva para não deixar ninguém sem resposta.
