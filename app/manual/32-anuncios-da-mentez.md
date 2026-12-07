---
titulo: Anúncios no Google da Mentez (Painel)
resumo: Como a equipe da Mentez conecta as contas de anúncio da Mentez e do Bem-Estar Mental, cria e gerencia campanhas de pesquisa com ajuda da IA e como o sistema registra a origem dos cadastros e envia as conversões ao Google.
icone: megaphone
ordem: 32
publico: equipe
atualizado: 2026-12-07
palavras: anúncios da mentez, google ads da mentez, painel, conversões, gclid, utm, origem do cadastro, bem-estar mental anúncios, campanha, campanha de pesquisa, pausar campanha, orçamento diário, palavras-chave, títulos, campanha de marca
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

## Campanhas de pesquisa
Com a conta escolhida, o cartão da marca mostra o botão **Campanhas de Mentez** (ou **Campanhas de Bem-Estar Mental**). Caminho: [Anúncios no Google](/anuncios) → **Campanhas de …**.

**A lista** mostra, no período de 7, 30 ou 90 dias: investimento, cliques, custo por clique e conversões (as contadas pelo Google e as registradas pelo sistema). Em cada campanha:
- **Orçamento/dia:** digite o novo valor (entre R$ 5 e R$ 5.000) e clique em **OK**.
- **Ativar / Pausar:** pede confirmação. Ao ativar, os anúncios passam a aparecer e a gastar até o orçamento diário.
- **Editar:** abre a campanha. Só dá para editar aqui campanhas com 1 grupo de anúncios e 1 anúncio (o formato criado pelo Painel); as outras são editadas no Google Ads.

**Nova campanha:**
1. Clique em **Nova campanha** e escolha o **público** e clique em **Aplicar público** (preenche nome e página de destino):
   - Mentez: **Psicólogos e clínicas (sistema)** ou **Marca Mentez (quem já procura pelo nome)**.
   - Bem-Estar Mental: **Pacientes procurando psicólogo**, **Psicólogos (perfil no portal)** ou **Marca Bem-Estar Mental**.
2. Ajuste o orçamento diário, o lance (**Maximizar cliques** para começar; **Maximizar conversões** quando já houver conversões), a página de destino e os locais (o padrão é Brasil; dá para trocar por estados ou cidades).
3. Clique em **Gerar textos com IA**: a IA preenche palavras-chave, palavras negativas, até 15 títulos (30 caracteres) e 4 descrições (90 caracteres), usando o teste grátis e o menor preço reais dos planos. Use **Observações para a IA** para pedir um destaque. Revise tudo antes de criar.
4. Clique em **Criar campanha (pausada)**. Ela nasce pausada: confira e clique em **Ativar** na lista.

Regras:
- A página de destino precisa ser de mentez.com.br (Mentez) ou de bemestarmental.com.br (Bem-Estar Mental).
- Nos anúncios do Bem-Estar Mental o sistema bloqueia promessa de cura e textos que apontam condição de saúde de quem lê (regra do Google). Os da Mentez anunciam software e não têm essa trava.
- Alterar títulos ou descrições manda o anúncio de novo para a revisão do Google (até 1 dia útil).
- A IA usa a chave de IA da plataforma, a mesma do blog do Bem-Estar Mental. Sem ela, o botão avisa.
- Toda criação, edição, pausa e mudança de orçamento fica no registro de atividades do Painel.

## Trocar ou desconectar
- **Trocar conta de anúncio:** escolhe outra conta da mesma conta Google. Depois, crie as conversões de novo.
- **Desconectar:** remove o acesso. As conversões guardadas são enviadas quando a marca for reconectada, se o clique tiver menos de 90 dias.
