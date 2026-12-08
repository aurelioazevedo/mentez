---
titulo: Anúncios no Google da Mentez (Painel)
resumo: Como a equipe da Mentez conecta as contas de anúncio da Mentez e do Bem-Estar Mental, cria e gerencia campanhas de pesquisa, Performance Max e vídeo no YouTube com ajuda da IA, acompanha o painel completo (funil, CAC, LTV/CAC, ritmo do mês, qualidade, coortes), recebe alertas no WhatsApp e como o sistema registra a origem dos cadastros e envia as conversões ao Google.
icone: megaphone
ordem: 32
publico: equipe
atualizado: 2026-12-08
palavras: anúncios da mentez, google ads da mentez, painel, conversões, gclid, utm, origem do cadastro, bem-estar mental anúncios, campanha, campanha de pesquisa, pausar campanha, orçamento diário, palavras-chave, títulos, campanha de marca, painel de anúncios, funil, cac, ltv, ltv/cac, coorte, índice de qualidade, ritmo de gasto, verba do mês, negativar busca, recomendações, alertas no whatsapp, alerta de anúncio reprovado, resumo semanal, aviso de gasto, performance max, pmax, vídeo, youtube, geração de demanda, demand gen, imagens do anúncio, logotipo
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
Com a conta escolhida, o cartão da marca libera o botão **Campanhas de Mentez** (ou **Campanhas de Bem-Estar Mental**). Caminho: [Anúncios no Google](/anuncios) → **Campanhas de …**.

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

## Performance Max e vídeo no YouTube
Além da pesquisa, a tela **Nova campanha** tem as abas **Pesquisa**, **Performance Max** e **Vídeo no YouTube**. Caminho: [Anúncios no Google](/anuncios) → **Campanhas de …** → **Nova campanha** → escolha a aba.

- **Performance Max:** o Google combina textos, imagens e (se tiver) vídeo e mostra o anúncio na Pesquisa, YouTube, Discover, Gmail, Maps e sites parceiros. Só vale ativar quando as conversões da marca já estão criadas e chegando, porque ela otimiza por conversões.
- **Vídeo no YouTube:** anúncio com um vídeo seu do YouTube, mostrado no YouTube, Discover e Gmail (no Google Ads aparece como campanha de **geração de demanda**).

Passo a passo:
1. Escolha o **público** e clique em **Aplicar público**.
2. Ajuste nome, orçamento diário, lance (**Maximizar conversões**; na Mentez dá para **Maximizar valor das conversões**, que usa o valor das assinaturas; no vídeo também **Maximizar cliques**), página de destino e locais.
3. **Vídeo:** cole o link do YouTube (youtu.be/… ou youtube.com/watch?v=…). É obrigatório no vídeo e opcional no Performance Max. O vídeo precisa estar público ou não listado.
4. Clique em **Gerar textos com IA** ou escreva: títulos (Performance Max: 3 a 15 com até 30 caracteres; vídeo: 1 a 5 com até 40), títulos longos (1 a 5, até 90), descrições (até 90; no Performance Max pelo menos 2 e uma com até 60) e o nome da empresa (até 25).
5. **Imagens** (só Performance Max): clique em **Enviar fotos**. Cada foto vira uma versão horizontal (1200×628) e uma quadrada (1200×1200), recortadas pelo centro. Mínimo 600×314 pixels; o ideal é 1200×1200 ou maior. Marque de 1 a 10 fotos. As fotos ficam guardadas para as próximas campanhas.
6. **Logotipo:** já vem o logotipo padrão da marca; **Enviar outro logotipo** aceita PNG, JPG, WebP ou SVG (mínimo 128×128).
7. Clique em **Criar campanha (pausada)** e ative na lista quando quiser começar.

Na lista, campanhas que não são de pesquisa mostram uma etiqueta com o tipo e o botão **Editar no Google Ads** no lugar de **Editar**: textos, imagens e vídeo dessas campanhas são alterados no Google Ads. Orçamento, ativar e pausar continuam no Painel. Se o Google recusar algo na criação, a mensagem dele aparece no topo do formulário, e nada é criado.

## Painel completo
Caminho: [Anúncios no Google](/anuncios) → **Painel completo** (no cartão da marca ou na lista de campanhas). Escolha 7, 30 ou 90 dias. Custo, cliques e qualidade vêm do Google Ads; cadastros, assinaturas, perfis, contatos e receita vêm do sistema, contando só quem chegou por clique em anúncio.

- **Indicadores:** investimento, cliques e custo por clique, resultados (Mentez: cadastros; Bem-Estar Mental: perfis e contatos de pacientes), clientes (Mentez: assinantes; Bem-Estar Mental: destaques pagos) com o **CAC** e o **LTV/CAC** (verde a partir de 3).
- **Funil:** impressões → cliques → cadastros → assinantes → 2ª mensalidade (Mentez); impressões → cliques → pacientes no WhatsApp e no agendar, perfis criados e destaques pagos (Bem-Estar Mental). Cada etapa mostra a porcentagem em relação à anterior.
- **Ritmo do mês:** gasto até agora, projeção (gasto + orçamentos ativos até o fim do mês) e a **verba do mês**. Preencha a verba e clique em **Salvar** para receber aviso quando o mês for passar dela ou sobrar.
- **Quanto vale um cliente:** receita média por mês, permanência, LTV (receita × permanência), CAC e em quantos meses o cliente paga o próprio custo. A permanência é calculada pelos cancelamentos; enquanto houver poucos, usa 24 meses (Mentez) ou 12 meses (Bem-Estar Mental). Para usar outro número, preencha **Permanência média (meses)**. O LTV não desconta impostos e custos.
- **Recomendações:** pausar palavra-chave ou campanha que gasta sem resultado, aumentar orçamento de quem traz resultado e perde buscas, negativar buscas sem relação, índice de qualidade baixo, campanha que não consegue gastar, ritmo do mês e LTV/CAC. Nada muda sozinho: cada uma tem um botão com confirmação.
- **Coortes:** quem se cadastrou em cada um dos últimos 6 meses, quantos pagaram, quantos seguem ativos, investimento do mês, CAC e retorno (receita já recebida ÷ investimento).
- **Campanhas:** resultado, clientes, CAC, parcela das buscas em que apareceu e ritmo de gasto de cada campanha.
- **Índice de qualidade:** nota de 1 a 10 do Google por palavra-chave e os 3 componentes (chance de clique, anúncio e página). Botão **Pausar** em cada palavra-chave.
- **O que as pessoas pesquisaram:** buscas reais que mostraram o anúncio, com o botão **Negativar** (vira palavra negativa na campanha).

## Alertas no WhatsApp
Caminho: [Anúncios no Google](/anuncios#alertas) → **Alertas no WhatsApp** (no fim da página).

1. Marque **Ligar os alertas**.
2. Em **Números que recebem**, coloque até 5 celulares, um por linha (DDD + número).
3. Escolha as **marcas** e **o que avisar** e clique em **Salvar alertas**.
4. Clique em **Enviar teste**: chega uma mensagem de confirmação e o resumo da semana de cada marca conectada.

Os avisos saem pelo **WhatsApp da Mentez** (Painel → Integrações → [WhatsApp e e-mail](/comunicacao)), que precisa estar conectado. Quem ativou o assunto **Alertas dos anúncios no Google** nas notificações do Painel também recebe no celular.

| Alerta | Quando chega |
|---|---|
| Gasto fora do ritmo | O mês vai fechar mais de 10% acima da **verba do mês** (definida no Painel completo). No máximo 1 por semana. |
| Campanha gastando sem resultado | Campanha ativa com 7 dias de gasto alto (a partir de R$ 100 ou 3 dias de orçamento) e 20 cliques, sem nenhum cadastro, perfil ou contato. No máximo 1 por semana por campanha. |
| Anúncio reprovado pelo Google | Anúncio ativo reprovado, com o motivo. 1 vez por anúncio e motivo. |
| Problema na conta | Conexão com o Google caiu, conta do Google Ads suspensa ou cancelada, ou conversões recusadas pelo Google nas últimas 24h. No máximo 1 por dia de cada tipo. |
| Novo cliente vindo de anúncio | Assinatura da Mentez ou destaque do Bem-Estar Mental de quem chegou por anúncio (só os que chegaram depois de ligar os alertas). |
| Resumo semanal | Toda segunda, a partir das 8h: investimento, cliques, resultados, clientes, CAC, LTV/CAC, ritmo do mês e a principal recomendação. |

- A conferência é feita a cada hora. Entre 21h e 7h nada é enviado: o que ficou pendente sai na manhã seguinte.
- Cada alerta é enviado uma vez só. **Últimos alertas** mostra o que saiu e se algum número falhou (situação “parcial” ou “erro”, com o motivo).

## Problemas comuns
- **“A foto tem … pixels; o mínimo é 600×314”:** envie uma foto maior (o ideal é 1200×1200 ou mais).
- **“Não achei esse vídeo no YouTube”:** confira o link e se o vídeo está público ou não listado (privado não serve).
- **Não aparecem os botões Campanhas e Painel completo (aparecem apagados):** falta escolher a conta de anúncio. O cartão mostra o passo a passo: conectar a conta Google → escolher a conta de anúncio → criar as conversões → campanhas e painel.
- **“Achei conta de anúncio, mas o Google não liberou o acesso” / “conta real: o token está em acesso de teste”:** o token de desenvolvedor da Mentez ainda está em acesso de teste e só funciona com contas de teste. Peça o **acesso Básico** no Google Ads: entre na conta de administrador (MCC) da Mentez → **Administrador → Central de API** → solicitar acesso Básico. Depois da aprovação (costuma levar de 1 a 5 dias úteis), marque “O Google aprovou o acesso básico” em [Google](/google) e recarregue a página de anúncios.
- **“Nenhuma conta de anúncio encontrada”:** a conta Google conectada não tem conta de anúncio comum (só administradora ou nenhuma). Crie a conta em ads.google.com, de preferência dentro da conta de administrador da Mentez, e clique em **Procurar contas de novo**.

## Trocar ou desconectar
- **Trocar conta de anúncio:** escolhe outra conta da mesma conta Google. Depois, crie as conversões de novo.
- **Desconectar:** remove o acesso. As conversões guardadas são enviadas quando a marca for reconectada, se o clique tiver menos de 90 dias.
