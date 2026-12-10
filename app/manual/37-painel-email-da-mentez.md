---
titulo: Painel da Mentez — e-mail da Mentez (SMTP e remetentes)
resumo: Onde configurar o servidor de envio da Mentez (Brevo, Hostinger ou outro) e os remetentes separados para e-mails do sistema e para campanhas.
icone: settings
ordem: 37
publico: equipe
atualizado: 2026-12-10
palavras: painel, e-mail, smtp, brevo, hostinger, remetente, ola@mentez.com.br, suporte@mentez.com.br, recuperação de senha, campanhas, responder para, reply-to, spf, dkim, dmarc, spam, e-mail de teste, logo
---

# Painel da Mentez — e-mail da Mentez (SMTP e remetentes)

## Onde fica
Painel da Mentez → **Integrações → WhatsApp e e-mail**, cartão **E-mail da Mentez (SMTP)**. Acessam os papéis Administrador e Financeiro.
É o e-mail da própria Mentez para falar com as clínicas. Ele não muda o e-mail de cada clínica com os pacientes dela.

## Provedor
- **Brevo (300 e-mails/dia grátis)**: o servidor `smtp-relay.brevo.com`, a porta 587 e o STARTTLS são preenchidos sozinhos ao salvar.
- **E-mail da Hostinger**: `smtp.hostinger.com`, porta 465, SSL.
- **Outro servidor SMTP**: preencha servidor, porta e segurança.

## Configurar a Brevo (plano grátis)
1. Crie a conta em brevo.com. O plano Free envia até 300 e-mails por dia, sem cartão.
2. Em **Remetentes, domínios e IPs dedicados → Domínios**, adicione `mentez.com.br` e copie os registros que a Brevo mostrar: o código da Brevo (TXT), o DKIM e o DMARC.
3. Cadastre esses registros no DNS do mentez.com.br, onde o domínio é gerenciado. Depois volte à Brevo e clique em **Autenticar**.
4. Em **Remetentes**, cadastre `ola@mentez.com.br` e o remetente do sistema (por exemplo, `suporte@mentez.com.br`).
5. Em **SMTP e API → SMTP**, gere uma **chave SMTP** e anote o **login SMTP**.
6. No Painel, escolha **Brevo**, preencha **Usuário** com o login SMTP e **Senha** com a chave SMTP, e salve.
7. Use **Enviar e-mail de teste** com cada remetente.

Com a Brevo, o envio só começa quando o login e a chave SMTP estão preenchidos. A senha fica guardada criptografada. Para trocar, preencha o campo de novo; em branco, a senha atual continua.

## Remetentes por tipo de e-mail
Os dois remetentes usam o mesmo servidor SMTP.
- **E-mails do sistema**: recuperação de senha, link de senha nova pelo Painel, chamados de suporte, avisos de assinatura e cobrança, afiliados e endereço da clínica. Sugestão: `suporte@mentez.com.br`.
- **Campanhas**: campanha de boas-vindas, convite do Indique e ganhe e e-mails de divulgação do Bem-Estar Mental. Sugestão: `ola@mentez.com.br`.
- **Responder para** (opcional): use quando a resposta deve cair em outra caixa, por exemplo um remetente que ninguém lê.
- Se as campanhas não tiverem e-mail próprio, elas saem pelo remetente do sistema.
- **E-mails das clínicas aos pacientes**: quando a clínica confirma o próprio e-mail com o código (Configurações → Lembretes), os avisos aos pacientes saem pela Mentez com o nome da clínica e este endereço como remetente; as respostas vão para o e-mail confirmado pela clínica. Sugestão: `avisos@mentez.com.br` (qualquer endereço do domínio autenticado na Brevo). Sem endereço próprio, usa o do sistema. Limite de 400 e-mails por clínica por dia.
- Os dois endereços precisam ser do domínio autenticado no provedor. Se não forem, os e-mails caem no spam ou são recusados.

## Visual dos e-mails
Todos os e-mails da Mentez saem com o mesmo visual: a logo da Mentez no topo azul-marinho, o texto, o botão verde-água e o rodapé “Inteligência para cuidar de quem cuida”.
Nos e-mails de campanha, o rodapé tem o link **Não quero mais receber estas dicas**.

## Problemas comuns
- **E-mail no spam**: confira se o domínio está autenticado (DKIM e DMARC) no provedor e se o remetente é do domínio mentez.com.br.
- **Erro de login (535)**: na Brevo, o usuário é o login SMTP, que não é o seu e-mail de acesso, e a senha é a chave SMTP, que não é a senha da conta.
- **Limite diário**: no plano grátis da Brevo, a partir de 300 e-mails no dia o envio para até o dia seguinte. Envios recusados aparecem com erro em **Últimos envios** da campanha.

## Logo ao lado do remetente (Gmail)
A bolinha com a inicial ao lado do nome do remetente não vem do sistema: o Gmail mostra a foto do perfil Google do endereço que envia.
- **Gratuito:** crie uma Conta do Google com o endereço que já existe (em accounts.google.com, escolha **Usar meu endereço de e-mail atual**), por exemplo `ola@mentez.com.br` e `suporte@mentez.com.br`. Depois coloque como foto do perfil a imagem `https://app.mentez.com.br/static/img/mentez/avatar-email.png`. A foto aparece para quem usa Gmail.
- **BIMI (pago):** mostra a logo verificada em Gmail, Yahoo e Apple Mail. Exige DMARC com `p=quarantine` ou `p=reject`, a logo em SVG e um certificado VMC ou CMC, que é pago por ano.
- O texto cinza depois do assunto (a prévia) é o começo da mensagem.
