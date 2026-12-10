---
titulo: Painel da Mentez — assinatura em nuvem (BirdID, VIDaaS)
resumo: Cadastro da Mentez como aplicação na Soluti (BirdID), na Valid (VIDaaS e certificado do CFM) e na Safeweb (SafeID), para todas as clínicas assinarem documentos com certificado em nuvem.
icone: settings
ordem: 38
publico: equipe
atualizado: 2026-12-10
palavras: painel, assinatura digital, certificado em nuvem, icp-brasil, birdid, soluti, vidaas, valid, cfm, safeid, safeweb, client_id, client_secret, redirect uri, endereço de retorno, homologação, psc
---

# Painel da Mentez — assinatura em nuvem (BirdID, VIDaaS)

Em **Integrações → Assinatura em nuvem** (só administradores) fica o cadastro da Mentez em cada certificadora. Com ele, os profissionais de **todas as clínicas** assinam declarações, atestados, relatórios, laudos e pareceres com o certificado em nuvem, aprovando no aplicativo do celular. Nenhuma clínica precisa pedir credenciais.

## Como cadastrar
1. Peça à certificadora o cadastro de aplicação para a API de assinatura em nuvem (PSC, padrão do ITI):
   - **Soluti** → BirdID;
   - **Valid** → VIDaaS (vale também para o certificado do CFM).
2. Informe o **endereço de retorno** mostrado na tela (`https://app.mentez.com.br/assinatura/retorno`), o nome "Mentez" e o CNPJ. É um endereço só para todas as clínicas.
3. Normalmente a certificadora libera primeiro a **homologação**. Cole o client_id e o client_secret, escolha **Homologação (testes)** e salve. Teste com um certificado de testes da própria certificadora.
4. Com as credenciais de produção, troque o ambiente para **Produção** e salve.

## Como funciona para a clínica
- A certificadora cadastrada aparece **ligada** em Configurações → Assinatura digital de cada clínica, marcada como "cadastro da Mentez". A clínica pode desligar.
- Se a clínica tiver cadastro próprio na certificadora, ela pode preencher as credenciais dela; nesse caso usa o próprio cadastro.
- O profissional escolhe o certificado em Minha conta → Certificado digital e clica em **Assinar com…** no documento. Depois de aprovar no celular, a certificadora volta para a Mentez, que repassa para a clínica certa e grava o PDF assinado (padrão ICP-Brasil, conferível em validar.iti.gov.br).

## Se der erro
- **"Não encontramos o pedido de assinatura"**: o pedido expirou (15 minutos) ou o link foi aberto fora do fluxo. Volte ao documento e clique em assinar de novo.
- **A certificadora recusou (invalid_client / redirect_uri)**: confira o client_id, o client_secret, o ambiente (homologação × produção) e se o endereço de retorno cadastrado na certificadora é exatamente o da tela.
- **Remover o client_secret** desliga a certificadora para as clínicas que usam o cadastro da Mentez.
