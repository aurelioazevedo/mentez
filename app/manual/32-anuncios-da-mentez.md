---
titulo: Anúncios no Google da Mentez (Painel)
resumo: Como a equipe da Mentez conecta as contas de anúncio da Mentez e do Bem-Estar Mental e como o sistema registra a origem dos cadastros e envia as conversões ao Google.
icone: megaphone
ordem: 32
publico: equipe
atualizado: 2026-12-07
palavras: anúncios da mentez, google ads da mentez, painel, conversões, gclid, utm, origem do cadastro, bem-estar mental anúncios, campanha
---
# Anúncios no Google da Mentez (Painel)

## O que é
Área do **Painel da Mentez** (equipe interna), em **Marketing → Anúncios no Google**, para anunciar a própria Mentez. Não é a mesma coisa que o Google Ads das clínicas, que fica em [Marketing → Google Ads](/marketing/google-ads) no sistema de cada clínica.
São duas contas de anúncio separadas:
- **Mentez:** anuncia o sistema para psicólogos e clínicas (site mentez.com.br e cadastro do teste grátis).
- **Bem-Estar Mental:** anuncia o portal para pacientes que procuram psicólogo e para profissionais que querem criar perfil.

Só administradores do Painel acessam.

## Conectar as contas
1. No Painel, abra **Marketing → Anúncios no Google**.
2. Em **Mentez**, clique em **Conectar conta Google** e entre com a conta que administra a conta de anúncio. Pode ser a mesma conta Google para as duas marcas.
3. Escolha a **conta de anúncio** da marca. Cada marca usa uma conta diferente; a conta já usada na outra marca aparece desativada.
4. Clique em **Criar conversões no Google Ads**. O sistema cria as conversões e liga a **marcação automática** dos cliques.
5. Repita para **Bem-Estar Mental**.

Para anunciar de verdade, o token de desenvolvedor da Mentez precisa ter acesso **Básico** aprovado pelo Google. Com acesso de teste, só funcionam contas de teste (o Painel avisa).

## Como a origem é registrada
- Quem chega por um anúncio do Google traz um identificador do clique. O site mentez.com.br e o portal Bem-Estar Mental guardam esse identificador por **90 dias** e o levam até o cadastro.
- Links com parâmetros UTM (Instagram, e-mail etc.) também ficam registrados, por exemplo `?utm_source=instagram&utm_campaign=lancamento`. Eles aparecem em **Cadastros por origem**, mas só cliques em anúncios do Google viram conversão no Google.
- Um novo clique em anúncio substitui a origem anterior. Na clínica, cadastros vindos de anúncio ficam com a origem **google-ads**.

## Conversões enviadas ao Google
O sistema envia as conversões sozinho, a cada hora, sem precisar de código nas páginas.
- **Mentez:** cadastro no teste grátis, assinatura (1º pagamento, com o valor) e 2ª mensalidade paga (só acompanhamento, não entra na otimização dos lances).
- **Bem-Estar Mental:** profissional criou perfil, profissional assinou destaque (com o valor), paciente chamou no WhatsApp e paciente foi agendar (pelos botões do perfil).

Na tabela **Conversões (30 dias)** você vê quantas foram enviadas, quantas aguardam e quantas o Google recusou. Em **Últimas conversões** aparece o motivo de cada recusa.
- Conversões criadas há pouco no Google só aceitam envios cerca de 6 horas depois; até lá ficam **aguardando** e o sistema tenta de novo.
- Cliques com mais de 90 dias **expiram** e não são mais enviados.
- **Enviar conversões agora** força o envio sem esperar a próxima hora.

## Endereços para os anúncios
Qualquer página do site ou do portal funciona como destino. Os principais aparecem em **Endereços para usar nos anúncios**, no cartão de cada marca: site, preços, recursos e cadastro do teste grátis (Mentez); início, busca, para profissionais e cadastro (Bem-Estar Mental).

## Trocar ou desconectar
- **Trocar conta de anúncio:** escolhe outra conta da mesma conta Google. Depois, crie as conversões de novo.
- **Desconectar:** remove o acesso. As conversões guardadas são enviadas quando a marca for reconectada, se o clique tiver menos de 90 dias.
