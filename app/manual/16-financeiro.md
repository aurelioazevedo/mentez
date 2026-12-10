---
titulo: Financeiro
resumo: Recebimentos dos pacientes, contas, pacotes, cobrança online com Pix e boleto, conciliação, acertos com profissionais, recibos e nota fiscal.
icone: wallet
ordem: 16
publico: equipe
atualizado: 2026-12-10
palavras: fechamento da sessão, recibo assinado, assinatura digital, certificado, financeiro, pagamento, receber, pix, boleto, cartão, cobrança, recibo, receita saúde, nota fiscal, nfs-e, pacote, conciliação, extrato, repasse, acerto, despesa, conta a pagar, fluxo de caixa, inadimplência, valor social, voluntário, gratuito, abatido
---
# Financeiro

## Abas
**Visão geral** (resultado dos últimos 6 meses, fluxo de caixa previsto, contas vencendo e pacientes em atraso) · **Pacientes** (recebimentos) · **Contas** (a pagar e a receber, contas fixas) · **Conciliação** · **Pacotes** · **Acertos** · **Relatórios** · **Notas fiscais** · **Convênios** · **Configurar**.
O psicólogo vê **Minhas finanças**; a administração vê a clínica toda.

## Receber de um paciente
1. Ao finalizar a sessão, o **Fechamento da sessão** pergunta o pagamento: **Recebi agora** (Pix, dinheiro, cartão, transferência…), **Enviar a cobrança pelo WhatsApp agora** ou **Cobrar depois**. Com o pagamento registrado, dá para mandar o recibo (WhatsApp ou e-mail) e emitir a NFS-e ali mesmo.
2. Para dar baixa depois: **Financeiro → Pacientes** ([abrir](/financeiro/receber)) → o lançamento → **Receber**.

## Valor social e atendimento voluntário
- Sessão de paciente com **valor social** gera o lançamento com o valor social e guarda o valor padrão do profissional, para mostrar quanto foi abatido.
- Sessão **voluntária** gera um lançamento de R$ 0,00 marcado **Gratuito**: não cobra, não tem recibo e falta não é cobrada.
- Em **Financeiro → Pacientes**, use os filtros **Valor social** e **Voluntário**.
- Em **Financeiro → Relatórios → Valor social e voluntário** ([abrir](/financeiro/relatorios?ver=social)) veja, por mês e por profissional, as sessões padrão, sociais (cobrado e abatido) e voluntárias (valor não cobrado), com planilha CSV.

## Emitir recibo
1. **Financeiro → Pacientes** → o pagamento recebido → **Recibo**.
2. O recibo sai com a identidade da clínica, CPF do paciente e do profissional, pronto para o **Receita Saúde**.
3. Envie pelo WhatsApp ou baixe o PDF. O paciente também encontra os recibos no app.

### Recibo com assinatura digital
Na página do recibo, o(a) profissional do atendimento vê o quadro **Assinatura digital**:
- **Assinar com o certificado em nuvem** (BirdID, VIDaaS…) e aprovar no celular, ou **Assinar com o A1** (senha do certificado).
- Token A3, outro certificado ou **gov.br**: clique em **Baixar o PDF** no quadro, assine esse arquivo em assinador.iti.br e envie o arquivo assinado (…_assinado.pdf) de volta. O PDF do **Imprimir / salvar em PDF** do navegador não é aceito: o sistema só confere o arquivo baixado pelo botão do quadro.
- Depois de assinado, aparece **Baixar o PDF assinado**. O paciente também baixa o recibo assinado no app (Recibos → Baixar o recibo com assinatura digital).
- A assinatura é sempre com o certificado pessoal de quem atendeu. Recibo emitido em nome da clínica (CNPJ) é assinado com o certificado da pessoa que atendeu, não com o e-CNPJ.

## Cobrança com Pix
- Chave Pix da clínica em **Financeiro → Configurar**: a cobrança sai com Pix copia e cola e QR code.
- Cobrança online (Asaas ou Mercado Pago) em [Configurações → Cobrança online](/configuracoes/cobranca): Pix, boleto e cartão com **baixa automática** quando o paciente paga.
- Lembrete de pagamento pendente pelo WhatsApp em [Recepção e atendimento](/configuracoes/atendimento).

## Pacotes
**Financeiro → Pacotes**: venda de pacotes de sessões com saldo que baixa a cada sessão realizada.

## Contas e despesas
**Financeiro → Contas**: contas a pagar e a receber, contas fixas mensais, anexos (comprovantes).

## Conciliação bancária
**Financeiro → Conciliação**: importe o extrato do banco (OFX/CSV) e confira os lançamentos.

## Acertos com profissionais
**Financeiro → Acertos**: repasse por percentual ou valor fixo por profissional, com o fechamento do período.

## Nota fiscal (NFS-e)
[Configurações → Nota fiscal](/configuracoes/nfse): emissão pelo Asaas, automática ao receber, em lote ou uma a uma, com envio ao paciente. Precisa do CNPJ da clínica. Profissional autônomo configura a sua em [Minha conta → Nota fiscal](/conta/fiscal/nfse).
