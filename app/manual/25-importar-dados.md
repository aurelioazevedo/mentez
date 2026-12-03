---
titulo: Importar pacientes e profissionais
resumo: Traga pacientes e a equipe de outro sistema por planilha (Excel ou CSV), com prévia e sem duplicar cadastros.
icone: users
ordem: 25
publico: equipe
atualizado: 2026-12-03
palavras: importar, importação, migrar, migração, planilha, excel, xlsx, csv, outro sistema, iclinic, feegow, psicomanager, ninsaude, cadastro em massa, em lote, trazer pacientes, trazer equipe
---
# Importar pacientes e profissionais

## Onde fica
**Configurações → Importar dados** ([abrir](/configuracoes/importar)). Só administradores.

## Antes de começar
1. No sistema antigo, exporte a lista de pacientes (e, se quiser, a da equipe) em **Excel (.xlsx)** ou **CSV**.
2. A primeira linha precisa ter os títulos das colunas (Nome, CPF, Celular…).
3. Arquivo do Excel antigo (.xls): abra no Excel e use **Salvar como → Pasta de Trabalho do Excel (.xlsx)**.
4. Sem exportação pronta? Baixe a **planilha-modelo** na mesma tela e preencha.
5. Limite: 5.000 linhas por arquivo (divida os maiores).

## Ordem recomendada
Importe primeiro os **profissionais** e depois os **pacientes**: assim cada paciente já chega ligado ao profissional responsável (a coluna “Profissional” é reconhecida pelo nome ou pelo e-mail).

## Passo a passo
1. Clique em **Enviar planilha** no quadro Pacientes ou Profissionais.
2. **Ligue as colunas**: o sistema já sugere o campo de cada coluna pelo título; confira e ajuste. Rua, número, bairro, cidade, UF e CEP viram um endereço só.
3. **Opções** (pacientes): profissional responsável padrão, guardar colunas não ligadas (convênio, carteirinha, indicação…) nas observações e se os pacientes já autorizaram mensagens.
4. Clique em **Atualizar prévia** e confira: novos, já cadastrados, com erro, repetidos e avisos (data, CPF, telefone ou e-mail inválidos). Dá para baixar a lista para conferir em CSV.
5. Clique em **Importar**. Nada é gravado antes disso; **Descartar** apaga o envio.

## Pacientes que já existem
Não há duplicação. É o mesmo paciente quando tem o mesmo **CPF**, ou o mesmo **nome** com o mesmo celular, e-mail ou data de nascimento. Nesse caso só os campos que estão **vazios** no Mentez são completados; nada que já está preenchido é trocado.

## Mensagens automáticas
Por padrão os pacientes importados entram **sem** lembretes, aniversário, pesquisa e convites automáticos. Marque a opção antes de importar, use **Ligar mensagens automáticas dos importados** na tela da importação, ou ligue paciente a paciente na ficha.

## Profissionais
- Perfis reconhecidos: psicólogo(a)/terapeuta, secretária/recepção, financeiro e administrador. Sem coluna de perfil, entram como Psicólogo(a).
- O e-mail é o login e é obrigatório. Quem já tem usuário com o mesmo e-mail é ignorado.
- Cada pessoa recebe uma **senha provisória**, mostrada **uma única vez** ao fim da importação: copie e entregue por um canal privado. No primeiro acesso o sistema pede uma senha nova.
- Profissionais que atendem contam no limite do plano; quem passar do limite não é importado (cadastre em [Usuários](/usuarios) para confirmar o profissional extra ou mude de plano).
- Depois, configure a [escala](/escala) de cada um.

## Desfazer
Na tela da importação de pacientes, **Desfazer** apaga os pacientes criados por ela nas primeiras **24 horas**, desde que ainda não tenham sessões, registros nem pagamentos. Os dados completados em pacientes que já existiam não são revertidos.

## Segurança
CPF, endereço e observações entram criptografados, como no cadastro normal. O conteúdo da planilha fica guardado (criptografado) só até a importação; envios não importados somem em 7 dias. Cada envio e importação fica no [registro de acessos](/configuracoes/acessos).

## Sessões e prontuário
Histórico de sessões e prontuário de outros sistemas ainda não entram por aqui: abra um chamado em [Suporte](/suporte/novo).
