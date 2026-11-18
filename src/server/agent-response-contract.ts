/** Canonical DexCalc Agent response schema. Keep in sync with docs/DEXCALC_AGENT_RESPONSE_BLOCKS_V1.md. */
export const AGENT_STRUCTURED_RESPONSE_SCHEMA = {
  "type": "object",
  "properties": {
    "schemaVersion": {
      "type": "string",
      "enum": [
        "1.0"
      ]
    },
    "summaryText": {
      "type": "string"
    },
    "blocks": {
      "type": "array",
      "items": {
        "anyOf": [
          {
            "type": "object",
            "properties": {
              "id": {
                "type": "string"
              },
              "type": {
                "type": "string",
                "enum": [
                  "heading"
                ]
              },
              "text": {
                "type": "string"
              },
              "level": {
                "type": "string",
                "enum": [
                  "1",
                  "2",
                  "3"
                ]
              }
            },
            "required": [
              "id",
              "type",
              "text",
              "level"
            ],
            "additionalProperties": false
          },
          {
            "type": "object",
            "properties": {
              "id": {
                "type": "string"
              },
              "type": {
                "type": "string",
                "enum": [
                  "paragraph"
                ]
              },
              "text": {
                "type": "string"
              },
              "tone": {
                "type": "string",
                "enum": [
                  "normal",
                  "muted",
                  "positive",
                  "warning",
                  "critical"
                ]
              }
            },
            "required": [
              "id",
              "type",
              "text",
              "tone"
            ],
            "additionalProperties": false
          },
          {
            "type": "object",
            "properties": {
              "id": {
                "type": "string"
              },
              "type": {
                "type": "string",
                "enum": [
                  "list"
                ]
              },
              "title": {
                "anyOf": [
                  {
                    "type": "string"
                  },
                  {
                    "type": "null"
                  }
                ]
              },
              "ordered": {
                "type": "boolean"
              },
              "items": {
                "type": "array",
                "items": {
                  "type": "object",
                  "properties": {
                    "id": {
                      "type": "string"
                    },
                    "text": {
                      "type": "string"
                    },
                    "detail": {
                      "anyOf": [
                        {
                          "type": "string"
                        },
                        {
                          "type": "null"
                        }
                      ]
                    }
                  },
                  "required": [
                    "id",
                    "text",
                    "detail"
                  ],
                  "additionalProperties": false
                }
              }
            },
            "required": [
              "id",
              "type",
              "title",
              "ordered",
              "items"
            ],
            "additionalProperties": false
          },
          {
            "type": "object",
            "properties": {
              "id": {
                "type": "string"
              },
              "type": {
                "type": "string",
                "enum": [
                  "table"
                ]
              },
              "title": {
                "anyOf": [
                  {
                    "type": "string"
                  },
                  {
                    "type": "null"
                  }
                ]
              },
              "headers": {
                "type": "array",
                "items": {
                  "type": "string"
                }
              },
              "rows": {
                "type": "array",
                "items": {
                  "type": "array",
                  "items": {
                    "type": "string"
                  }
                }
              },
              "caption": {
                "anyOf": [
                  {
                    "type": "string"
                  },
                  {
                    "type": "null"
                  }
                ]
              }
            },
            "required": [
              "id",
              "type",
              "title",
              "headers",
              "rows",
              "caption"
            ],
            "additionalProperties": false
          },
          {
            "type": "object",
            "properties": {
              "id": {
                "type": "string"
              },
              "type": {
                "type": "string",
                "enum": [
                  "metrics"
                ]
              },
              "title": {
                "anyOf": [
                  {
                    "type": "string"
                  },
                  {
                    "type": "null"
                  }
                ]
              },
              "metrics": {
                "type": "array",
                "items": {
                  "type": "object",
                  "properties": {
                    "id": {
                      "type": "string"
                    },
                    "label": {
                      "type": "string"
                    },
                    "value": {
                      "type": "string"
                    },
                    "unit": {
                      "anyOf": [
                        {
                          "type": "string"
                        },
                        {
                          "type": "null"
                        }
                      ]
                    },
                    "comparison": {
                      "anyOf": [
                        {
                          "type": "string"
                        },
                        {
                          "type": "null"
                        }
                      ]
                    },
                    "trend": {
                      "type": "string",
                      "enum": [
                        "up",
                        "down",
                        "flat",
                        "unknown"
                      ]
                    },
                    "description": {
                      "anyOf": [
                        {
                          "type": "string"
                        },
                        {
                          "type": "null"
                        }
                      ]
                    }
                  },
                  "required": [
                    "id",
                    "label",
                    "value",
                    "unit",
                    "comparison",
                    "trend",
                    "description"
                  ],
                  "additionalProperties": false
                }
              }
            },
            "required": [
              "id",
              "type",
              "title",
              "metrics"
            ],
            "additionalProperties": false
          },
          {
            "type": "object",
            "properties": {
              "id": {
                "type": "string"
              },
              "type": {
                "type": "string",
                "enum": [
                  "chart"
                ]
              },
              "title": {
                "anyOf": [
                  {
                    "type": "string"
                  },
                  {
                    "type": "null"
                  }
                ]
              },
              "description": {
                "anyOf": [
                  {
                    "type": "string"
                  },
                  {
                    "type": "null"
                  }
                ]
              },
              "chart": {
                "type": "object",
                "properties": {
                  "chartType": {
                    "type": "string",
                    "enum": [
                      "line",
                      "bar",
                      "area",
                      "donut"
                    ]
                  },
                  "xAxisLabel": {
                    "anyOf": [
                      {
                        "type": "string"
                      },
                      {
                        "type": "null"
                      }
                    ]
                  },
                  "yAxisLabel": {
                    "anyOf": [
                      {
                        "type": "string"
                      },
                      {
                        "type": "null"
                      }
                    ]
                  },
                  "valuePrefix": {
                    "anyOf": [
                      {
                        "type": "string"
                      },
                      {
                        "type": "null"
                      }
                    ]
                  },
                  "valueSuffix": {
                    "anyOf": [
                      {
                        "type": "string"
                      },
                      {
                        "type": "null"
                      }
                    ]
                  },
                  "legendVisible": {
                    "type": "boolean"
                  },
                  "series": {
                    "type": "array",
                    "items": {
                      "type": "object",
                      "properties": {
                        "id": {
                          "type": "string"
                        },
                        "label": {
                          "type": "string"
                        },
                        "points": {
                          "type": "array",
                          "items": {
                            "type": "object",
                            "properties": {
                              "label": {
                                "type": "string"
                              },
                              "value": {
                                "type": "number"
                              }
                            },
                            "required": [
                              "label",
                              "value"
                            ],
                            "additionalProperties": false
                          }
                        }
                      },
                      "required": [
                        "id",
                        "label",
                        "points"
                      ],
                      "additionalProperties": false
                    }
                  }
                },
                "required": [
                  "chartType",
                  "xAxisLabel",
                  "yAxisLabel",
                  "valuePrefix",
                  "valueSuffix",
                  "legendVisible",
                  "series"
                ],
                "additionalProperties": false
              }
            },
            "required": [
              "id",
              "type",
              "title",
              "description",
              "chart"
            ],
            "additionalProperties": false
          },
          {
            "type": "object",
            "properties": {
              "id": {
                "type": "string"
              },
              "type": {
                "type": "string",
                "enum": [
                  "calculation_card"
                ]
              },
              "title": {
                "anyOf": [
                  {
                    "type": "string"
                  },
                  {
                    "type": "null"
                  }
                ]
              },
              "calculation": {
                "type": "object",
                "properties": {
                  "calculatorId": {
                    "type": "string"
                  },
                  "calculatorTitle": {
                    "type": "string"
                  },
                  "primaryLabel": {
                    "type": "string"
                  },
                  "primaryValue": {
                    "type": "string"
                  },
                  "currencyCode": {
                    "anyOf": [
                      {
                        "type": "string"
                      },
                      {
                        "type": "null"
                      }
                    ]
                  },
                  "inputsSummary": {
                    "type": "string"
                  },
                  "savedCalculationId": {
                    "anyOf": [
                      {
                        "type": "string"
                      },
                      {
                        "type": "null"
                      }
                    ]
                  },
                  "supportingMetrics": {
                    "type": "array",
                    "items": {
                      "type": "object",
                      "properties": {
                        "id": {
                          "type": "string"
                        },
                        "label": {
                          "type": "string"
                        },
                        "value": {
                          "type": "string"
                        },
                        "unit": {
                          "anyOf": [
                            {
                              "type": "string"
                            },
                            {
                              "type": "null"
                            }
                          ]
                        },
                        "comparison": {
                          "anyOf": [
                            {
                              "type": "string"
                            },
                            {
                              "type": "null"
                            }
                          ]
                        },
                        "trend": {
                          "type": "string",
                          "enum": [
                            "up",
                            "down",
                            "flat",
                            "unknown"
                          ]
                        },
                        "description": {
                          "anyOf": [
                            {
                              "type": "string"
                            },
                            {
                              "type": "null"
                            }
                          ]
                        }
                      },
                      "required": [
                        "id",
                        "label",
                        "value",
                        "unit",
                        "comparison",
                        "trend",
                        "description"
                      ],
                      "additionalProperties": false
                    }
                  },
                  "breakdown": {
                    "type": "array",
                    "items": {
                      "type": "object",
                      "properties": {
                        "label": {
                          "type": "string"
                        },
                        "value": {
                          "type": "string"
                        }
                      },
                      "required": [
                        "label",
                        "value"
                      ],
                      "additionalProperties": false
                    }
                  }
                },
                "required": [
                  "calculatorId",
                  "calculatorTitle",
                  "primaryLabel",
                  "primaryValue",
                  "currencyCode",
                  "inputsSummary",
                  "savedCalculationId",
                  "supportingMetrics",
                  "breakdown"
                ],
                "additionalProperties": false
              },
              "actions": {
                "type": "array",
                "items": {
                  "type": "object",
                  "properties": {
                    "id": {
                      "type": "string"
                    },
                    "label": {
                      "type": "string"
                    },
                    "kind": {
                      "type": "string",
                      "enum": [
                        "open_plan",
                        "open_schedule",
                        "open_calculator",
                        "open_saved_calculation",
                        "copy_text",
                        "continue_prompt"
                      ]
                    },
                    "targetId": {
                      "anyOf": [
                        {
                          "type": "string"
                        },
                        {
                          "type": "null"
                        }
                      ]
                    },
                    "prompt": {
                      "anyOf": [
                        {
                          "type": "string"
                        },
                        {
                          "type": "null"
                        }
                      ]
                    },
                    "isPrimary": {
                      "type": "boolean"
                    }
                  },
                  "required": [
                    "id",
                    "label",
                    "kind",
                    "targetId",
                    "prompt",
                    "isPrimary"
                  ],
                  "additionalProperties": false
                }
              }
            },
            "required": [
              "id",
              "type",
              "title",
              "calculation",
              "actions"
            ],
            "additionalProperties": false
          },
          {
            "type": "object",
            "properties": {
              "id": {
                "type": "string"
              },
              "type": {
                "type": "string",
                "enum": [
                  "plan_preview"
                ]
              },
              "title": {
                "anyOf": [
                  {
                    "type": "string"
                  },
                  {
                    "type": "null"
                  }
                ]
              },
              "plan": {
                "type": "object",
                "properties": {
                  "planId": {
                    "type": "string"
                  },
                  "title": {
                    "type": "string"
                  },
                  "planType": {
                    "type": "string"
                  },
                  "description": {
                    "anyOf": [
                      {
                        "type": "string"
                      },
                      {
                        "type": "null"
                      }
                    ]
                  },
                  "targetAmountFormatted": {
                    "anyOf": [
                      {
                        "type": "string"
                      },
                      {
                        "type": "null"
                      }
                    ]
                  },
                  "deadlineFormatted": {
                    "anyOf": [
                      {
                        "type": "string"
                      },
                      {
                        "type": "null"
                      }
                    ]
                  },
                  "progressPercent": {
                    "type": "integer"
                  },
                  "completedCount": {
                    "type": "integer"
                  },
                  "totalCount": {
                    "type": "integer"
                  },
                  "status": {
                    "type": "string",
                    "enum": [
                      "active",
                      "archived",
                      "completed"
                    ]
                  },
                  "highlights": {
                    "type": "array",
                    "items": {
                      "type": "string"
                    }
                  }
                },
                "required": [
                  "planId",
                  "title",
                  "planType",
                  "description",
                  "targetAmountFormatted",
                  "deadlineFormatted",
                  "progressPercent",
                  "completedCount",
                  "totalCount",
                  "status",
                  "highlights"
                ],
                "additionalProperties": false
              },
              "actions": {
                "type": "array",
                "items": {
                  "type": "object",
                  "properties": {
                    "id": {
                      "type": "string"
                    },
                    "label": {
                      "type": "string"
                    },
                    "kind": {
                      "type": "string",
                      "enum": [
                        "open_plan",
                        "open_schedule",
                        "open_calculator",
                        "open_saved_calculation",
                        "copy_text",
                        "continue_prompt"
                      ]
                    },
                    "targetId": {
                      "anyOf": [
                        {
                          "type": "string"
                        },
                        {
                          "type": "null"
                        }
                      ]
                    },
                    "prompt": {
                      "anyOf": [
                        {
                          "type": "string"
                        },
                        {
                          "type": "null"
                        }
                      ]
                    },
                    "isPrimary": {
                      "type": "boolean"
                    }
                  },
                  "required": [
                    "id",
                    "label",
                    "kind",
                    "targetId",
                    "prompt",
                    "isPrimary"
                  ],
                  "additionalProperties": false
                }
              }
            },
            "required": [
              "id",
              "type",
              "title",
              "plan",
              "actions"
            ],
            "additionalProperties": false
          },
          {
            "type": "object",
            "properties": {
              "id": {
                "type": "string"
              },
              "type": {
                "type": "string",
                "enum": [
                  "schedule_preview"
                ]
              },
              "title": {
                "anyOf": [
                  {
                    "type": "string"
                  },
                  {
                    "type": "null"
                  }
                ]
              },
              "schedule": {
                "type": "object",
                "properties": {
                  "scheduleId": {
                    "type": "string"
                  },
                  "title": {
                    "type": "string"
                  },
                  "scheduleType": {
                    "type": "string",
                    "enum": [
                      "task",
                      "reminder",
                      "event",
                      "financial_date"
                    ]
                  },
                  "formattedDateTime": {
                    "type": "string"
                  },
                  "timezone": {
                    "type": "string"
                  },
                  "allDay": {
                    "type": "boolean"
                  },
                  "recurrenceSummary": {
                    "anyOf": [
                      {
                        "type": "string"
                      },
                      {
                        "type": "null"
                      }
                    ]
                  },
                  "reminderOffsetMinutes": {
                    "anyOf": [
                      {
                        "type": "integer"
                      },
                      {
                        "type": "null"
                      }
                    ]
                  },
                  "amountFormatted": {
                    "anyOf": [
                      {
                        "type": "string"
                      },
                      {
                        "type": "null"
                      }
                    ]
                  },
                  "category": {
                    "anyOf": [
                      {
                        "type": "string"
                      },
                      {
                        "type": "null"
                      }
                    ]
                  },
                  "status": {
                    "type": "string",
                    "enum": [
                      "scheduled",
                      "completed",
                      "cancelled"
                    ]
                  }
                },
                "required": [
                  "scheduleId",
                  "title",
                  "scheduleType",
                  "formattedDateTime",
                  "timezone",
                  "allDay",
                  "recurrenceSummary",
                  "reminderOffsetMinutes",
                  "amountFormatted",
                  "category",
                  "status"
                ],
                "additionalProperties": false
              },
              "actions": {
                "type": "array",
                "items": {
                  "type": "object",
                  "properties": {
                    "id": {
                      "type": "string"
                    },
                    "label": {
                      "type": "string"
                    },
                    "kind": {
                      "type": "string",
                      "enum": [
                        "open_plan",
                        "open_schedule",
                        "open_calculator",
                        "open_saved_calculation",
                        "copy_text",
                        "continue_prompt"
                      ]
                    },
                    "targetId": {
                      "anyOf": [
                        {
                          "type": "string"
                        },
                        {
                          "type": "null"
                        }
                      ]
                    },
                    "prompt": {
                      "anyOf": [
                        {
                          "type": "string"
                        },
                        {
                          "type": "null"
                        }
                      ]
                    },
                    "isPrimary": {
                      "type": "boolean"
                    }
                  },
                  "required": [
                    "id",
                    "label",
                    "kind",
                    "targetId",
                    "prompt",
                    "isPrimary"
                  ],
                  "additionalProperties": false
                }
              }
            },
            "required": [
              "id",
              "type",
              "title",
              "schedule",
              "actions"
            ],
            "additionalProperties": false
          },
          {
            "type": "object",
            "properties": {
              "id": {
                "type": "string"
              },
              "type": {
                "type": "string",
                "enum": [
                  "checklist"
                ]
              },
              "title": {
                "anyOf": [
                  {
                    "type": "string"
                  },
                  {
                    "type": "null"
                  }
                ]
              },
              "checklist": {
                "type": "object",
                "properties": {
                  "checklistId": {
                    "type": "string"
                  },
                  "planId": {
                    "anyOf": [
                      {
                        "type": "string"
                      },
                      {
                        "type": "null"
                      }
                    ]
                  },
                  "title": {
                    "type": "string"
                  },
                  "completedCount": {
                    "type": "integer"
                  },
                  "totalCount": {
                    "type": "integer"
                  },
                  "items": {
                    "type": "array",
                    "items": {
                      "type": "object",
                      "properties": {
                        "id": {
                          "type": "string"
                        },
                        "text": {
                          "type": "string"
                        },
                        "detail": {
                          "anyOf": [
                            {
                              "type": "string"
                            },
                            {
                              "type": "null"
                            }
                          ]
                        },
                        "checked": {
                          "type": "boolean"
                        },
                        "canToggle": {
                          "type": "boolean"
                        }
                      },
                      "required": [
                        "id",
                        "text",
                        "detail",
                        "checked",
                        "canToggle"
                      ],
                      "additionalProperties": false
                    }
                  }
                },
                "required": [
                  "checklistId",
                  "planId",
                  "title",
                  "completedCount",
                  "totalCount",
                  "items"
                ],
                "additionalProperties": false
              }
            },
            "required": [
              "id",
              "type",
              "title",
              "checklist"
            ],
            "additionalProperties": false
          },
          {
            "type": "object",
            "properties": {
              "id": {
                "type": "string"
              },
              "type": {
                "type": "string",
                "enum": [
                  "approval_card"
                ]
              },
              "title": {
                "anyOf": [
                  {
                    "type": "string"
                  },
                  {
                    "type": "null"
                  }
                ]
              },
              "approval": {
                "type": "object",
                "properties": {
                  "approvalId": {
                    "type": "string"
                  },
                  "toolCallId": {
                    "type": "string"
                  },
                  "title": {
                    "type": "string"
                  },
                  "description": {
                    "type": "string"
                  },
                  "impactSummary": {
                    "type": "string"
                  },
                  "riskClassification": {
                    "type": "string",
                    "enum": [
                      "REVERSIBLE_WRITE",
                      "DESTRUCTIVE_OR_SENSITIVE"
                    ]
                  },
                  "requiresExplicitApproval": {
                    "type": "boolean"
                  },
                  "expiresAt": {
                    "anyOf": [
                      {
                        "type": "string"
                      },
                      {
                        "type": "null"
                      }
                    ]
                  }
                },
                "required": [
                  "approvalId",
                  "toolCallId",
                  "title",
                  "description",
                  "impactSummary",
                  "riskClassification",
                  "requiresExplicitApproval",
                  "expiresAt"
                ],
                "additionalProperties": false
              }
            },
            "required": [
              "id",
              "type",
              "title",
              "approval"
            ],
            "additionalProperties": false
          },
          {
            "type": "object",
            "properties": {
              "id": {
                "type": "string"
              },
              "type": {
                "type": "string",
                "enum": [
                  "document_summary"
                ]
              },
              "title": {
                "anyOf": [
                  {
                    "type": "string"
                  },
                  {
                    "type": "null"
                  }
                ]
              },
              "document": {
                "type": "object",
                "properties": {
                  "fileName": {
                    "type": "string"
                  },
                  "mimeType": {
                    "type": "string"
                  },
                  "pageCount": {
                    "anyOf": [
                      {
                        "type": "integer"
                      },
                      {
                        "type": "null"
                      }
                    ]
                  },
                  "summary": {
                    "type": "string"
                  },
                  "keyFigures": {
                    "type": "array",
                    "items": {
                      "type": "object",
                      "properties": {
                        "id": {
                          "type": "string"
                        },
                        "label": {
                          "type": "string"
                        },
                        "value": {
                          "type": "string"
                        },
                        "unit": {
                          "anyOf": [
                            {
                              "type": "string"
                            },
                            {
                              "type": "null"
                            }
                          ]
                        },
                        "comparison": {
                          "anyOf": [
                            {
                              "type": "string"
                            },
                            {
                              "type": "null"
                            }
                          ]
                        },
                        "trend": {
                          "type": "string",
                          "enum": [
                            "up",
                            "down",
                            "flat",
                            "unknown"
                          ]
                        },
                        "description": {
                          "anyOf": [
                            {
                              "type": "string"
                            },
                            {
                              "type": "null"
                            }
                          ]
                        }
                      },
                      "required": [
                        "id",
                        "label",
                        "value",
                        "unit",
                        "comparison",
                        "trend",
                        "description"
                      ],
                      "additionalProperties": false
                    }
                  },
                  "dates": {
                    "type": "array",
                    "items": {
                      "type": "object",
                      "properties": {
                        "label": {
                          "type": "string"
                        },
                        "date": {
                          "type": "string"
                        }
                      },
                      "required": [
                        "label",
                        "date"
                      ],
                      "additionalProperties": false
                    }
                  },
                  "warnings": {
                    "type": "array",
                    "items": {
                      "type": "string"
                    }
                  },
                  "sourceReferences": {
                    "type": "array",
                    "items": {
                      "type": "object",
                      "properties": {
                        "label": {
                          "type": "string"
                        },
                        "page": {
                          "anyOf": [
                            {
                              "type": "integer"
                            },
                            {
                              "type": "null"
                            }
                          ]
                        }
                      },
                      "required": [
                        "label",
                        "page"
                      ],
                      "additionalProperties": false
                    }
                  }
                },
                "required": [
                  "fileName",
                  "mimeType",
                  "pageCount",
                  "summary",
                  "keyFigures",
                  "dates",
                  "warnings",
                  "sourceReferences"
                ],
                "additionalProperties": false
              }
            },
            "required": [
              "id",
              "type",
              "title",
              "document"
            ],
            "additionalProperties": false
          },
          {
            "type": "object",
            "properties": {
              "id": {
                "type": "string"
              },
              "type": {
                "type": "string",
                "enum": [
                  "copy_card"
                ]
              },
              "title": {
                "anyOf": [
                  {
                    "type": "string"
                  },
                  {
                    "type": "null"
                  }
                ]
              },
              "copy": {
                "type": "object",
                "properties": {
                  "label": {
                    "type": "string"
                  },
                  "text": {
                    "type": "string"
                  },
                  "contentType": {
                    "type": "string",
                    "enum": [
                      "plain_text",
                      "markdown",
                      "csv"
                    ]
                  },
                  "message": {
                    "anyOf": [
                      {
                        "type": "string"
                      },
                      {
                        "type": "null"
                      }
                    ]
                  }
                },
                "required": [
                  "label",
                  "text",
                  "contentType",
                  "message"
                ],
                "additionalProperties": false
              }
            },
            "required": [
              "id",
              "type",
              "title",
              "copy"
            ],
            "additionalProperties": false
          },
          {
            "type": "object",
            "properties": {
              "id": {
                "type": "string"
              },
              "type": {
                "type": "string",
                "enum": [
                  "partial_result"
                ]
              },
              "title": {
                "anyOf": [
                  {
                    "type": "string"
                  },
                  {
                    "type": "null"
                  }
                ]
              },
              "partial": {
                "type": "object",
                "properties": {
                  "message": {
                    "type": "string"
                  },
                  "reason": {
                    "type": "string",
                    "enum": [
                      "missing_information",
                      "unreadable_attachment",
                      "incomplete_data",
                      "tool_failed",
                      "permission_required",
                      "partial_processing"
                    ]
                  },
                  "missingInformation": {
                    "type": "array",
                    "items": {
                      "type": "string"
                    }
                  },
                  "canRetry": {
                    "type": "boolean"
                  },
                  "retryLabel": {
                    "anyOf": [
                      {
                        "type": "string"
                      },
                      {
                        "type": "null"
                      }
                    ]
                  },
                  "relatedOperationId": {
                    "anyOf": [
                      {
                        "type": "string"
                      },
                      {
                        "type": "null"
                      }
                    ]
                  }
                },
                "required": [
                  "message",
                  "reason",
                  "missingInformation",
                  "canRetry",
                  "retryLabel",
                  "relatedOperationId"
                ],
                "additionalProperties": false
              }
            },
            "required": [
              "id",
              "type",
              "title",
              "partial"
            ],
            "additionalProperties": false
          },
          {
            "type": "object",
            "properties": {
              "id": {
                "type": "string"
              },
              "type": {
                "type": "string",
                "enum": [
                  "error_card"
                ]
              },
              "title": {
                "anyOf": [
                  {
                    "type": "string"
                  },
                  {
                    "type": "null"
                  }
                ]
              },
              "error": {
                "type": "object",
                "properties": {
                  "code": {
                    "type": "string"
                  },
                  "message": {
                    "type": "string"
                  },
                  "recoverable": {
                    "type": "boolean"
                  },
                  "retryLabel": {
                    "anyOf": [
                      {
                        "type": "string"
                      },
                      {
                        "type": "null"
                      }
                    ]
                  },
                  "relatedOperationId": {
                    "anyOf": [
                      {
                        "type": "string"
                      },
                      {
                        "type": "null"
                      }
                    ]
                  }
                },
                "required": [
                  "code",
                  "message",
                  "recoverable",
                  "retryLabel",
                  "relatedOperationId"
                ],
                "additionalProperties": false
              }
            },
            "required": [
              "id",
              "type",
              "title",
              "error"
            ],
            "additionalProperties": false
          }
        ]
      }
    },
    "continuationSuggestions": {
      "type": "array",
      "items": {
        "type": "object",
        "properties": {
          "id": {
            "type": "string"
          },
          "label": {
            "type": "string"
          },
          "prompt": {
            "type": "string"
          }
        },
        "required": [
          "id",
          "label",
          "prompt"
        ],
        "additionalProperties": false
      }
    },
    "isPartial": {
      "type": "boolean"
    },
    "partialReason": {
      "anyOf": [
        {
          "type": "string"
        },
        {
          "type": "null"
        }
      ]
    }
  },
  "required": [
    "schemaVersion",
    "summaryText",
    "blocks",
    "continuationSuggestions",
    "isPartial",
    "partialReason"
  ],
  "additionalProperties": false
} as const;
