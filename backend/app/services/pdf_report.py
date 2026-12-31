import io
import hashlib
from datetime import datetime, timezone
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle

def build_executive_pdf(audit_data: dict) -> bytes:
    buffer = io.BytesIO()
    doc = SimpleDocTemplate(
        buffer,
        pagesize=A4,
        rightMargin=40,
        leftMargin=40,
        topMargin=40,
        bottomMargin=40,
    )

    styles = getSampleStyleSheet()
    navy = colors.HexColor("#0A192F")
    emerald = colors.HexColor("#059669")
    slate = colors.HexColor("#334155")
    light_bg = colors.HexColor("#F1F5F9")

    title_style = ParagraphStyle(
        "CTTitle",
        parent=styles["Heading1"],
        fontSize=20,
        textColor=colors.white,
        spaceAfter=4,
    )
    subtitle_style = ParagraphStyle(
        "CTSub",
        parent=styles["Normal"],
        fontSize=10,
        textColor=colors.HexColor("#A7F3D0"),
    )
    section_style = ParagraphStyle(
        "CTSection",
        parent=styles["Heading2"],
        fontSize=13,
        textColor=navy,
        spaceBefore=14,
        spaceAfter=8,
    )
    body_style = ParagraphStyle(
        "CTBody",
        parent=styles["Normal"],
        fontSize=10,
        textColor=slate,
        leading=14,
    )

    story = []

    # En-tête officiel CyberTrust - CT inc
    header_table = Table(
        [[
            Paragraph("<b>CyberTrust GRC — Rapport d'Audit Exécutif</b>", title_style),
        ], [
            Paragraph("Délivré par CyberTrust - CT inc | Conformité ISO/IEC 27001, NIST CSF 2.0 & Directives ANC", subtitle_style),
        ]],
        colWidths=[515],
    )
    header_table.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), navy),
        ("TOPPADDING", (0, 0), (-1, 0), 16),
        ("BOTTOMPADDING", (0, 1), (-1, 1), 16),
        ("LEFTPADDING", (0, 0), (-1, -1), 18),
        ("RIGHTPADDING", (0, 0), (-1, -1), 18),
    ]))
    story.append(header_table)
    story.append(Spacer(1, 16))

    # Métadonnées de l'organisation
    now_str = datetime.now(timezone.utc).strftime("%d/%m/%Y à %H:%M UTC")
    org = audit_data.get("organization", "Organisation Non Spécifiée")
    sector = audit_data.get("sector", "Général")
    audit_id = audit_data.get("id", "CERT-CT-2026")

    story.append(Paragraph("1. Synthèse de l'Évaluation", section_style))
    meta_table = Table(
        [
            ["Organisation auditée :", org, "Date d'émission :", now_str],
            ["Secteur d'activité :", sector, "Référence Audit :", str(audit_id)[:18]],
        ],
        colWidths=[115, 145, 105, 150],
    )
    meta_table.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), light_bg),
        ("FONTNAME", (0, 0), (0, -1), "Helvetica-Bold"),
        ("FONTNAME", (2, 0), (2, -1), "Helvetica-Bold"),
        ("FONTSIZE", (0, 0), (-1, -1), 9),
        ("TEXTCOLOR", (0, 0), (-1, -1), slate),
        ("PADDING", (0, 0), (-1, -1), 8),
        ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#CBD5E1")),
    ]))
    story.append(meta_table)
    story.append(Spacer(1, 14))

    # KPIs de conformité
    score = audit_data.get("maturity_score", 0)
    level = audit_data.get("maturity_level", "En développement")
    iso = audit_data.get("iso27001_alignment", 0)
    nist = audit_data.get("nist_csf_alignment", 0)

    kpi_table = Table(
        [
            ["Score Global de Maturité", "Alignement ISO/IEC 27001", "Alignement NIST CSF 2.0"],
            [f"{score} / 100 ({level})", f"{iso} %", f"{nist} %"],
        ],
        colWidths=[171, 172, 172],
    )
    kpi_table.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), navy),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
        ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
        ("FONTSIZE", (0, 0), (-1, 0), 9),
        ("ALIGN", (0, 0), (-1, -1), "CENTER"),
        ("BACKGROUND", (0, 1), (-1, 1), colors.HexColor("#ECFDF5")),
        ("TEXTCOLOR", (0, 1), (-1, 1), emerald),
        ("FONTNAME", (0, 1), (-1, 1), "Helvetica-Bold"),
        ("FONTSIZE", (0, 1), (-1, 1), 13),
        ("PADDING", (0, 0), (-1, -1), 10),
        ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#A7F3D0")),
    ]))
    story.append(kpi_table)
    story.append(Spacer(1, 16))

    # Plan d'action priorisé
    story.append(Paragraph("2. Plan de Remédiation Priorisé (Recommandations ANC & GRC)", section_style))
    remediation = audit_data.get("remediation_plan", [])

    if not remediation:
        story.append(Paragraph(
            "Félicitations : tous les contrôles fondamentaux évalués sont conformes aux exigences de référence.",
            body_style,
        ))
    else:
        rows = [["#", "Recommandation Technique & Gouvernance", "Priorité", "Statut"]]
        for idx, item in enumerate(remediation, start=1):
            rows.append([
                str(idx),
                Paragraph(item.get("recommendation", ""), body_style),
                item.get("priority", "MOYENNE"),
                item.get("status", "À planifier"),
            ])
        rem_table = Table(rows, colWidths=[25, 340, 75, 75])
        rem_table.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (-1, 0), navy),
            ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
            ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
            ("FONTSIZE", (0, 0), (-1, -1), 9),
            ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
            ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, light_bg]),
            ("PADDING", (0, 0), (-1, -1), 7),
            ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#CBD5E1")),
        ]))
        story.append(rem_table)

    story.append(Spacer(1, 16))

    # Decision RSSI / COMSI (Human-in-the-Loop), si le dossier en a une
    rssi_decision = audit_data.get("rssi_decision")
    if rssi_decision:
        story.append(Paragraph("3. Validation Human-in-the-Loop (RSSI / COMSI)", section_style))
        rssi_label = "APPROUVÉ POUR LIVRAISON" if rssi_decision == "APPROUVE" else "APPROUVÉ AVEC RÉSERVES MINEURES"
        story.append(Paragraph(
            f"Décision : <b>{rssi_label}</b><br/>Validé par : {audit_data.get('rssi_signed_by', 'RSSI / COMSI — CyberTrust inc')}",
            body_style,
        ))
        story.append(Spacer(1, 12))

    # Signature & empreinte d'intégrité
    sig_hash = hashlib.sha256(f"{org}-{score}-{now_str}".encode()).hexdigest()[:32].upper()
    story.append(Paragraph("4. Attestation & Intégrité Documentaire", section_style))
    story.append(Paragraph(
        f"Ce rapport exécutif a été généré automatiquement par la plateforme souveraine <b>CyberTrust GRC</b> "
        f"(<b>CyberTrust - CT inc</b>).<br/>"
        f"Empreinte numérique de vérification : <font face='Courier'>SHA256:{sig_hash}</font>",
        body_style,
    ))

    doc.build(story)
    return buffer.getvalue()
