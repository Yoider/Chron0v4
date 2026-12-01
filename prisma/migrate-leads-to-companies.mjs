import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  const leads = await prisma.companyLead.findMany({
    orderBy: { createdAt: "asc" },
  });

  let createdCompanies = 0;
  let linkedExisting = 0;
  let createdContacts = 0;
  let createdNodes = 0;
  let createdEmails = 0;

  for (const lead of leads) {
    let company = await prisma.company.findUnique({
      where: { legacyLeadId: lead.id },
      include: {
        contacts: true,
        contextNodes: true,
        emails: true,
      },
    });

    if (!company) {
      const byName = await prisma.company.findFirst({
        where: {
          name: { equals: lead.companyName.trim(), mode: "insensitive" },
          legacyLeadId: null,
        },
        include: {
          contacts: true,
          contextNodes: true,
          emails: true,
        },
      });

      if (byName) {
        company = await prisma.company.update({
          where: { id: byName.id },
          data: { legacyLeadId: lead.id },
          include: {
            contacts: true,
            contextNodes: true,
            emails: true,
          },
        });
        linkedExisting += 1;
      } else {
        company = await prisma.company.create({
          data: {
            name: lead.companyName.trim(),
            websiteUrl: lead.websiteUrl,
            portalUrl: lead.portalUrl,
            sourceEvent: lead.sourceEvent || "InproInnova 2026",
            tier: lead.tier,
            status: lead.status,
            techStack: lead.techStack,
            generalSummary: lead.conversationNotes,
            nextFollowUpAt: lead.nextFollowUpAt,
            legacyLeadId: lead.id,
            createdAt: lead.createdAt,
          },
          include: {
            contacts: true,
            contextNodes: true,
            emails: true,
          },
        });
        createdCompanies += 1;
      }
    } else {
      linkedExisting += 1;
    }

    let primaryContact = company.contacts.find((c) => c.isPrimary) ?? null;

    if (!primaryContact && (lead.contactName || lead.email || lead.phone)) {
      const candidateName = lead.contactName?.trim() || "Contacto Principal";
      const existingContact = company.contacts.find(
        (c) =>
          (lead.email &&
            c.email &&
            c.email.toLowerCase() === lead.email.trim().toLowerCase()) ||
          c.name.toLowerCase() === candidateName.toLowerCase()
      );

      if (existingContact) {
        primaryContact = existingContact;
      } else {
        primaryContact = await prisma.companyContact.create({
          data: {
            companyId: company.id,
            name: candidateName,
            role: lead.contactRole,
            email: lead.email,
            phone: lead.phone,
            isPrimary: true,
            notes: lead.conversationNotes,
          },
        });
        createdContacts += 1;
      }
    }

    const hasOverviewNode = company.contextNodes.some(
      (n) => n.nodeType === "OVERVIEW" && n.source === "SYSTEM"
    );

    if (!hasOverviewNode) {
      await prisma.companyContextNode.create({
        data: {
          companyId: company.id,
          occurredAt: lead.createdAt,
          nodeType: "OVERVIEW",
          title: `Origen: ${lead.sourceEvent || "InproInnova 2026"}`,
          description:
            lead.conversationNotes?.trim() ||
            `Ficha inicial migrada para ${lead.companyName}${
              lead.techStack ? ` (Stack: ${lead.techStack})` : ""
            }.`,
          source: "SYSTEM",
        },
      });
      createdNodes += 1;
    }

    if (lead.emailDraft?.trim() || lead.emailSubject?.trim()) {
      const subject =
        lead.emailSubject?.trim() || `Contacto — ${lead.companyName}`;
      const body = lead.emailDraft?.trim() || "";
      const isOutbound = Boolean(
        lead.sentAt ||
          lead.status === "SENT" ||
          lead.status === "FOLLOW_UP" ||
          lead.status === "INTERVIEW"
      );

      const emailAlreadyExists = company.emails.some(
        (em) =>
          (lead.lastGmailMessageId &&
            em.gmailMessageId === lead.lastGmailMessageId) ||
          (em.subject === subject && em.body === body)
      );

      if (!emailAlreadyExists && body) {
        const emailRecord = await prisma.companyEmail.create({
          data: {
            companyId: company.id,
            contactId: primaryContact?.id ?? null,
            direction: isOutbound ? "OUTBOUND" : "DRAFT",
            toEmail: lead.email,
            subject,
            body,
            gmailThreadId: lead.externalThreadId,
            gmailMessageId: isOutbound ? lead.lastGmailMessageId : null,
            sentAt: isOutbound ? lead.sentAt ?? lead.updatedAt : null,
          },
        });
        createdEmails += 1;

        if (isOutbound) {
          await prisma.companyContextNode.create({
            data: {
              companyId: company.id,
              relatedEmailId: emailRecord.id,
              occurredAt: lead.sentAt ?? lead.updatedAt,
              nodeType: "EMAIL_SENT",
              title: `Correo enviado: ${subject}`,
              description: `Enviado a ${lead.email || primaryContact?.name || company.name}`,
              source: "SYSTEM",
            },
          });
          createdNodes += 1;
        }
      }
    }

    if (lead.lastReplyAt && lead.lastReplySnippet) {
      const replyNodeExists = company.contextNodes.some(
        (n) =>
          n.nodeType === "EMAIL_REPLY" &&
          n.description === lead.lastReplySnippet
      );
      if (!replyNodeExists) {
        await prisma.companyContextNode.create({
          data: {
            companyId: company.id,
            occurredAt: lead.lastReplyAt,
            nodeType: "EMAIL_REPLY",
            title: "Respuesta registrada vía Gmail",
            description: lead.lastReplySnippet,
            source: "SYSTEM",
          },
        });
        createdNodes += 1;
      }
    }
  }

  const totalCompanies = await prisma.company.count();
  console.log(
    JSON.stringify(
      {
        leadsScanned: leads.length,
        createdCompanies,
        linkedExisting,
        createdContacts,
        createdNodes,
        createdEmails,
        totalCompanies,
      },
      null,
      2
    )
  );
}

main()
  .catch((err) => {
    console.error("Error migrating CompanyLead -> Company:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
