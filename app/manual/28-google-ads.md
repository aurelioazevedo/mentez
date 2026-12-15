---
titulo: Google Ads e Perfil da Empresa
resumo: Anunciar o consultório na pesquisa do Google com a própria conta, criar e acompanhar campanhas pelo Mentez, medir contatos e pacientes vindos do anúncio, gerar anúncios dentro das normas do CFP e montar o Perfil da Empresa no Google.
icone: megaphone
ordem: 28
publico: equipe
atualizado: 2026-12-15
palavras: google ads, criar campanha, conectar google ads, orçamento, custo por paciente, pausar campanha, anúncio, anunciar no google, adwords, campanha, palavra-chave, conversão, tag do google, gtag, AW-, gclid, sufixo do url final, utm, cookies, aviso de cookies, perfil da empresa, google meu negócio, google maps, avaliações, remarketing, anúncio de psicólogo, cfp publicidade
---
# Google Ads e Perfil da Empresa

Fica em **Marketing → Google Ads** (só administradores). É um módulo do plano: se o plano da clínica não incluir, a aba **Google Ads** não aparece no menu de Marketing (quem abrir o endereço direto vê “Este recurso não está no seu plano atual” e o botão **Ver planos**). A conta do Google Ads é **da clínica**: o pagamento dos anúncios vai direto ao Google, no cartão ou boleto da clínica. O Mentez instala a tag no site, mede os contatos que vieram do anúncio e mostra no CRM quem virou paciente.

## Antes de começar
- Crie a conta em ads.google.com com o e-mail Google da clínica.
- Publique o site em **Marketing → Site**: ele é o destino do anúncio.
- O Google trata psicologia como **saúde**: não é permitido remarketing nem público por condição de saúde. Anuncie por **palavra-chave e local**, na Rede de Pesquisa.

## Ligar a tag e as conversões
1. No Google Ads, vá em **Metas → Conversões → Nova ação de conversão → Site**, informe o endereço do site e escolha **configurar manualmente**.
2. Crie três ações: **Clique no WhatsApp**, **Formulário enviado** e **Agendamento on-line**.
3. Em “Configuração da tag → Usar a tag do Google”, copie o **ID da tag** (AW-…) e a **etiqueta** de cada ação (o trecho depois da barra em `send_to`). Pode colar o `AW-…/etiqueta` inteiro.
4. Em **Marketing → Google Ads → Tag e conversões**, cole o ID e as etiquetas e clique em **Salvar**. Todas as páginas do site e landing pages passam a ter a tag na hora.

Para desligar, apague o ID e salve.

## Aviso de cookies (LGPD)
Com a tag ligada, o site mostra um aviso de cookies na primeira visita. A tag do Google **só carrega depois que a pessoa clica em Aceitar**. Quem recusa continua usando o site normalmente, sem nada do Google. O link **Cookies** no rodapé permite mudar a escolha. A política de privacidade do site é atualizada sozinha, explicando o uso da tag. A personalização de anúncios fica desligada e nenhuma informação de saúde é enviada ao Google.

## Sufixo do URL final
No Google Ads, em **Administrador → Configurações da conta → Opções de URL do anúncio → Sufixo do URL final**, cole o texto mostrado na tela (botão **Copiar**). Ative também a **codificação automática (gclid)**. Assim a campanha e a palavra-chave chegam ao site e à oportunidade do CRM.

Em **Nomes das campanhas** você pode dar nome ao número da campanha (ex.: `21334455 = Ansiedade Campinas`), para os relatórios ficarem legíveis.

## Origem do anúncio no CRM
- **Formulário:** quem chega pelo anúncio e envia o formulário vira uma oportunidade com campanha e palavra-chave.
- **WhatsApp:** quem chega pelo anúncio e clica no WhatsApp leva um **“Código do site: XXXXX”** no fim da mensagem pronta. Quando a mensagem chega, o Mentez liga a conversa à campanha. O atendente virtual (Zelo) não vê o código.
- No card do CRM aparece a linha “📣 Anúncio do Google · campanha · palavra-chave”, e no quadro o selo **anúncio**.
- Vale sempre o **primeiro contato**: se a pessoa voltar por outro anúncio, a origem original é mantida.

## Assistente de anúncios
Informe os serviços ou temas, a cidade e a modalidade e clique em **Gerar anúncio**. A IA devolve palavras-chave, palavras negativas, 15 títulos (até 30 caracteres), 4 descrições (até 90) e dicas. Cada linha mostra a contagem de caracteres, e o sistema destaca em vermelho o que passa do limite ou fere as normas:
- promessa de cura ou de resultado;
- preço ou promoção como chamariz (inclusive “primeira sessão grátis”);
- depoimentos ou avaliações;
- superlativos (“melhor”, “nº 1”);
- frases sobre a condição de saúde de quem lê (“Você tem ansiedade?”), proibidas pelo Google.

Use **Copiar** em cada bloco e cole no Google Ads. Revise sempre: a responsabilidade pelo anúncio é do profissional (Código de Ética e Resolução CFP nº 3/2007).

## Perfil da Empresa no Google (gratuito)
O cartão do consultório no Google Maps ficou numa aba própria: [Marketing → Perfil no Google](/marketing/perfil-google), com os dados prontos para copiar, os textos gerados com IA e o passo a passo. Veja o artigo **Perfil no Google**.

## Resultados
A seção **Resultados** mostra, em 30, 90, 180 ou 365 dias, os contatos vindos de anúncio por campanha e por palavra-chave e quantos **viraram pacientes** (com pelo menos uma sessão realizada). Custo, cliques e impressões ficam no próprio Google Ads.

## Campanhas pelo Mentez (conta conectada)
Se aparecer “A Mentez ainda está concluindo a ativação da integração com o Google Ads”, o problema está na configuração da Mentez (não na sua conta): tente mais tarde ou fale com o suporte.

Quando a Mentez libera a integração, aparece no topo da tela o bloco **Campanhas no Google Ads**:
1. Clique em **Conectar Google Ads**, entre com a conta Google que acessa o Google Ads da clínica e autorize.
2. Escolha a **conta do Google Ads**. Aparecem as contas comuns e ativas que a conta Google acessa, inclusive as que ficam dentro de uma conta de administrador (marcadas “pela conta de administrador…”). Contas de administrador e contas encerradas não podem ser escolhidas; elas ficam listadas em **Contas encontradas que não podem ser usadas**, com o motivo. Se só houver conta de administrador, entre nela em ads.google.com, vá em **Contas → + → Criar nova conta** e crie uma conta comum dentro dela. O bloco **Automático** e as campanhas só aparecem depois de escolher a conta comum.
3. Clique em **Configurar conversões automaticamente** (ou use o **Automático**, abaixo): o Mentez cria as três conversões no Google Ads, salva as etiquetas e liga a tag no site, sem copiar código.

**Automático (site e landing pages):** no bloco **Automático: anúncios para o site e as landing pages**, marque as páginas publicadas que quer anunciar, informe o **orçamento diário por campanha**, confira as **cidades ou regiões** (a cidade da clínica já vem escolhida) e, se quiser, escreva **destaques** (temas que devem aparecer no anúncio). Clique em **Criar tudo automaticamente**. O Mentez:
1. cria as três conversões no Google Ads (WhatsApp, formulário e agendamento), pega a tag (AW-…) e as etiquetas, salva tudo em **Tag e conversões** e liga a tag no site e nas landing pages;
2. liga a **marcação automática (gclid)** da conta;
3. para cada página, a IA lê o texto da própria página (sem preços) e gera palavras-chave, negativas, títulos e descrições dentro das normas do CFP e do Google; o Mentez cria uma campanha de pesquisa **pausada** apontando para aquela página, com **Maximizar conversões** quando as conversões estão ligadas.

O andamento aparece passo a passo na tela. Ao final, clique em **Ver as campanhas**, revise e clique em **Ativar**. Os textos usados ficam em **Anúncios criados automaticamente**. Páginas que já têm campanha automática aparecem indicadas e vêm desmarcadas.

**Criar uma campanha manualmente:** gere o anúncio no **Assistente de anúncios** e clique em **Usar na nova campanha** (títulos e descrições com aviso ficam de fora). Depois:
- dê um nome e informe o **orçamento diário**;
- escolha a estratégia: **Maximizar cliques** para começar, ou **Maximizar conversões** com as conversões ligadas;
- busque e escolha as **cidades ou regiões**;
- escolha a **página de destino** (site ou landing page) e revise palavras-chave, negativas, títulos e descrições.

Antes de enviar, o Mentez confere os limites de caracteres e as normas do CFP e do Google. A campanha é criada **pausada**, só na Rede de Pesquisa, em português, com o sufixo de rastreio já configurado. Quando o Google aponta uma política que aceita pedido de exceção (comum em psicologia: “Saúde em publicidade personalizada” em palavras-chave como “psicoterapia presencial”), o Mentez pede a exceção e reenvia automaticamente; o Google revisa o anúncio. Se o Google recusar algum texto de forma definitiva, a mensagem mostra qual foi.

**Acompanhar:** a tabela mostra, por campanha, situação, orçamento diário (editável), cliques, custo, contatos, pacientes e **custo por paciente**, em 7, 30 ou 90 dias. **Ativar** começa a veicular e a cobrar no pagamento cadastrado no Google Ads; **Pausar** interrompe. O Google pode levar até 1 dia útil para revisar anúncios novos.

**Editar uma campanha:** na tabela, clique em **Editar**. Dá para mudar nome, orçamento diário, página de destino, cidades ou regiões, caminhos exibidos, palavras-chave, palavras negativas, títulos e descrições. Ao clicar em **Salvar no Google Ads**, o Mentez confere os limites de caracteres e as normas do CFP e do Google e envia só o que mudou, de uma vez (se algo for recusado, nada muda e o formulário volta com o seu texto e o motivo). O anúncio alterado volta para a revisão do Google (até 1 dia útil). Campanhas com mais de um grupo de anúncios ou anúncio, criadas fora do Mentez, são editadas pelo Google Ads.

**Desempenho e recomendações:** o botão **Desempenho e recomendações** (no bloco de campanhas) abre um painel com 7, 30 ou 90 dias:
- totais: investido, exibições, cliques, taxa de clique, custo por clique, contatos (CRM), pacientes e custo por contato e por paciente;
- **Recomendações** com um botão para cada uma: pausar palavra-chave que gastou mais do que um contato costuma custar sem trazer nenhum; negativar buscas que geram cliques sem contato (vagas, curso, grátis…); aumentar o orçamento de campanha que traz resultado mas perde exibições por falta de orçamento; pausar campanha que gastou bastante sem nenhum contato; revisar títulos quando poucos clicam ou o anúncio aparece pouco por classificação; trocar textos que o Google marcou como “baixo”. Com poucos dados, o painel recomenda esperar (cerca de 2 semanas ou 30 cliques) antes de pausar;
- **Campanhas da melhor para a pior** (pacientes, depois contatos, depois custo por contato), com a parcela das buscas em que o anúncio apareceu;
- **Palavras-chave** (com botão **Pausar**), **O que as pessoas pesquisaram** (com botão **Negativar**) e a avaliação do Google para cada título e descrição.

Nada é pausado ou alterado sozinho: cada ação pede confirmação.

**Desconectar** tira a conta do Mentez, mas as campanhas continuam no Google Ads.

Contas de teste do Google Ads aparecem para o Google como “encerradas”, mas funcionam normalmente e podem ser escolhidas.

Se aparecer “acesso … em modo de teste”, a integração da Mentez ainda aguarda aprovação do Google e só funciona com contas de teste.
