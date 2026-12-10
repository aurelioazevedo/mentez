---
titulo: WhatsApp e lembretes
resumo: Conectar o WhatsApp da clínica, lembretes automáticos, confirmações e lembretes por e-mail e SMS.
icone: message
ordem: 8
publico: equipe
atualizado: 2026-12-10
palavras: e-mail da clínica, código de confirmação, smtp, enviar e-mail ao paciente, whatsapp, qr code, conectar, desconectou, lembrete, confirmação, mensagem automática, modelo de mensagem, sms, e-mail, número por profissional
---
# WhatsApp e lembretes

## Conectar
1. [Configurações → WhatsApp](/configuracoes/whatsapp).
2. No celular do consultório: WhatsApp → **Aparelhos conectados** → **Conectar aparelho** → leia o QR code.
3. Se a conexão cair, o Início mostra um alerta: é só ler o QR code de novo.

## Um número por profissional
Clínicas em que cada profissional agenda pelo próprio WhatsApp podem conectar um número por profissional, na mesma tela. Lembretes e o Zelo usam o número do profissional responsável pelo paciente.

## O que sai pelo WhatsApp
Lembrete da sessão, confirmação de agendamento, aviso de remarcação, termos, pré-anamnese, exercícios, cobranças com Pix, oferta da lista de espera, aniversário, pesquisa de satisfação e o atendimento do Zelo.
- Os textos podem ser editados em [Configurações → WhatsApp](/configuracoes/whatsapp) (modelos com {nome}, {data}, {hora} e outros).
- Só recebe quem autorizou mensagens no cadastro.

## Lembretes por e-mail e SMS
[Configurações → Lembretes](/configuracoes/lembretes): lembrete também por e-mail (com o evento para a agenda do celular) e SMS, com link para confirmar ou remarcar.

### E-mail da clínica sem configurar servidor
É o e-mail de todos os avisos ao paciente: lembretes, termos, formulários, nota fiscal e aniversário.
1. Em [Configurações → Lembretes](/configuracoes/lembretes#email-clinica), no quadro **E-mail da clínica para os pacientes**, digite o e-mail da clínica (ou o seu, se atende sozinho) e clique em **Enviar código**.
2. Abra a caixa desse e-mail, copie o código de 6 dígitos (vale 15 minutos) e clique em **Confirmar**.
3. Pronto: os e-mails saem pela Mentez com o nome da clínica no remetente, e as respostas dos pacientes chegam no e-mail confirmado. Use **Enviar e-mail de teste** para conferir.
- Para trocar o e-mail, digite o novo e clique em **Trocar o e-mail** (novo código).
- Quem prefere o próprio servidor escolhe **Pelo meu servidor de e-mail (SMTP)** em "Como enviar os e-mails" e preenche servidor, usuário e senha.
- Há um limite diário de envios por clínica pela Mentez; se for atingido, os próximos saem no dia seguinte.

## Paciente não recebeu o lembrete?
1. Veja se há alerta de WhatsApp desconectado no Início.
2. Confira o número e a autorização de mensagens no cadastro do paciente.
3. Veja a aba **WhatsApp** da ficha: a mensagem aparece como enviada ou com erro.
