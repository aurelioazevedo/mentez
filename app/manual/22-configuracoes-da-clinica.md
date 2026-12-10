---
titulo: Configurações da clínica
resumo: Identidade, plano e assinatura, assinatura digital (certificado em nuvem), domínio próprio, Google Agenda, locação de espaços, monitoramento e dados de demonstração.
icone: settings
ordem: 22
publico: equipe
atualizado: 2026-12-10
palavras: configurações, identidade, logo, cores, plano, assinatura, assinatura digital, certificado em nuvem, birdid, vidaas, fatura, mudar plano, cancelar, domínio, google agenda, locação, aluguel de sala, monitoramento, dados de exemplo, demonstração
---
# Configurações da clínica

Tudo fica na **engrenagem** do topo ([Configurações](/configuracoes)), com a situação de cada item.

## Identidade da clínica
[Abrir](/configuracoes/identidade): nome, CRP, contatos, endereço, logo (claro e escuro), símbolo, favicon, até 4 cores e estilo visual.

## Plano e assinatura
[Abrir](/configuracoes/assinatura): plano atual, recursos incluídos, trocar de plano, pagar, faturas e cancelar. Recurso marcado como "de outro plano" precisa de upgrade.

## Assinatura digital (certificado em nuvem)
[Abrir](/configuracoes/assinatura-digital): certificadoras liberadas para os profissionais assinarem documentos com certificado em nuvem (BirdID, VIDaaS, SafeID e o certificado do CFM), aprovando no celular.
- Onde aparece **cadastro da Mentez**, já está pronto: basta deixar **Liberar** marcado. Desmarque para não oferecer aquela certificadora.
- Os campos client_id e client_secret só servem se a clínica tiver cadastro próprio na certificadora (aí ela usa o próprio no lugar do da Mentez).
- Cada profissional escolhe o certificado em [Minha conta → Certificado digital](/conta#certificado).

## Domínio próprio
[Abrir](/configuracoes/dominio): use seu domínio para o sistema e para o site. Crie no DNS o registro indicado; a Mentez emite o certificado (https) sozinha. Ao tornar um domínio principal (ou removê-lo), os links das próximas teleconsultas são refeitos com o novo endereço; para usar um domínio só na teleconsulta, veja [Teleconsulta](/ajuda/teleconsulta).

Na Cloudflare, o registro pode ficar **com proxy** (nuvem laranja) ou **somente DNS** (nuvem cinza). Com a nuvem laranja, escolha em SSL/TLS → Visão geral o modo **Full**: a Mentez confirma o domínio abrindo o endereço pela própria Cloudflare (a confirmação pode levar alguns minutos). No modo “Flexible” o endereço não abre. Redes com filtro (como o Fortinet de empresas) costumam bloquear domínios recém-apontados direto para um servidor; atrás da Cloudflare isso costuma não acontecer.

## Google Agenda
[Abrir](/configuracoes/google): sincronização com a agenda Google de cada profissional.

## Importar dados
[Abrir](/configuracoes/importar): pacientes e profissionais de outro sistema por planilha (Excel ou CSV), com prévia e sem duplicar cadastros. Veja [Importar pacientes e profissionais](/ajuda/importar-dados).

## Jogos
[Abrir](/configuracoes/jogos): jogos terapêuticos para crianças na teleconsulta e no consultório. Vem ligado; desligado, some o menu **Jogos** e o botão **Jogos** da sala. Veja [Jogos](/ajuda/jogos).

## Locação de espaços
[Abrir](/configuracoes/locacao): aluguel de consultórios e salas por hora, período, diária ou plano mensal, integrado ao financeiro. Depois de ligado, aparece o menu **Locação**.

## Monitoramento e alertas
[Abrir](/configuracoes/monitoramento): avisos de WhatsApp desconectado, falhas de envio e outros alertas.

## Dados e demonstração
[Abrir](/configuracoes/dados): dados de exemplo para apresentar o sistema e limpeza de pacientes, agenda, financeiro e CRM (com cópia de segurança antes).
