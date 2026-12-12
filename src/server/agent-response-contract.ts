/** Canonical DexCalc Agent response schema. Keep in sync with docs/DEXCALC_AGENT_RESPONSE_BLOCKS_V1.md. */
export const AGENT_STRUCTURED_RESPONSE_SCHEMA = {
  "type": "object",
  "properties": {
    "version": {
      "type": "string",
      "enum": [
        "1.0"
      ]
    },
    "schemaVersion": {
      "type": "string",
      "enum": [
        "1.0"
      ]
    },
    "mode": {
      "type": "string"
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
    "summaryText": {
      "type": "string",
      "description": "One-line plain-text fallback for notifications and previews only. It must not shorten, replace, or repeat the full conversational answer in blocks."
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
              "fallbackText": {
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
              "text",
              "level",
              "title",
              "fallbackText"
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
              "fallbackText": {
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
              "text",
              "tone",
              "title",
              "fallbackText"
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
              },
              "fallbackText": {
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
              "ordered",
              "items",
              "fallbackText"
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
              },
              "fallbackText": {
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
              "caption",
              "fallbackText"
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
                    },
                    "positive": {
                      "type": "boolean"
                    }
                  },
                  "required": [
                    "id",
                    "label",
                    "value",
                    "unit",
                    "comparison",
                    "trend",
                    "description",
                    "positive"
                  ],
                  "additionalProperties": false
                }
              },
              "fallbackText": {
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
              "metrics",
              "fallbackText"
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
                      "scatter",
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
                              },
                              "xValue": {
                                "anyOf": [
                                  {
                                    "type": "number"
                                  },
                                  {
                                    "type": "null"
                                  }
                                ]
                              },
                              "secondaryValue": {
                                "anyOf": [
                                  {
                                    "type": "number"
                                  },
                                  {
                                    "type": "null"
                                  }
                                ]
                              }
                            },
                            "required": [
                              "label",
                              "value",
                              "xValue",
                              "secondaryValue"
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
                  },
                  "headline": {
                    "anyOf": [
                      {
                        "type": "string"
                      },
                      {
                        "type": "null"
                      }
                    ]
                  },
                  "takeaway": {
                    "anyOf": [
                      {
                        "type": "string"
                      },
                      {
                        "type": "null"
                      }
                    ]
                  },
                  "xLabels": {
                    "type": "array",
                    "items": {
                      "type": "string"
                    }
                  },
                  "isSample": {
                    "type": "boolean"
                  },
                  "lineStyle": {
                    "type": "string",
                    "enum": [
                      "straight",
                      "smooth",
                      "step"
                    ]
                  },
                  "showPointMarkers": {
                    "type": "boolean"
                  },
                  "showAreaFill": {
                    "type": "boolean"
                  },
                  "interaction": {
                    "type": "object",
                    "properties": {
                      "inspectable": {
                        "type": "boolean"
                      },
                      "showStatistics": {
                        "type": "boolean"
                      },
                      "showRangeSelector": {
                        "type": "boolean"
                      },
                      "allowDataEditing": {
                        "type": "boolean"
                      },
                      "rangeOptions": {
                        "type": "array",
                        "items": {
                          "type": "string",
                          "enum": [
                            "1M",
                            "3M",
                            "6M",
                            "12M",
                            "ALL"
                          ]
                        }
                      },
                      "defaultRange": {
                        "type": "string",
                        "enum": [
                          "1M",
                          "3M",
                          "6M",
                          "12M",
                          "ALL"
                        ]
                      }
                    },
                    "required": [
                      "inspectable",
                      "showStatistics",
                      "showRangeSelector",
                      "allowDataEditing",
                      "rangeOptions",
                      "defaultRange"
                    ],
                    "additionalProperties": false
                  }
                },
                "required": [
                  "chartType",
                  "xAxisLabel",
                  "yAxisLabel",
                  "valuePrefix",
                  "valueSuffix",
                  "legendVisible",
                  "series",
                  "headline",
                  "takeaway",
                  "xLabels",
                  "isSample",
                  "lineStyle",
                  "showPointMarkers",
                  "showAreaFill",
                  "interaction"
                ],
                "additionalProperties": false
              },
              "fallbackText": {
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
              "description",
              "chart",
              "fallbackText"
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
                  "interactive_calculator"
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
              "fallbackText": {
                "anyOf": [
                  {
                    "type": "string"
                  },
                  {
                    "type": "null"
                  }
                ]
              },
              "calculator": {
                "type": "object",
                "properties": {
                  "calculatorId": {
                    "type": "string"
                  },
                  "calculatorTitle": {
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
                  "inputs": {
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
                        "control": {
                          "type": "string",
                          "enum": [
                            "slider",
                            "number"
                          ]
                        },
                        "value": {
                          "type": "number"
                        },
                        "min": {
                          "anyOf": [
                            {
                              "type": "number"
                            },
                            {
                              "type": "null"
                            }
                          ]
                        },
                        "max": {
                          "anyOf": [
                            {
                              "type": "number"
                            },
                            {
                              "type": "null"
                            }
                          ]
                        },
                        "step": {
                          "anyOf": [
                            {
                              "type": "number"
                            },
                            {
                              "type": "null"
                            }
                          ]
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
                        "precision": {
                          "type": "integer",
                          "minimum": 0,
                          "maximum": 8
                        }
                      },
                      "required": [
                        "id",
                        "label",
                        "control",
                        "value",
                        "min",
                        "max",
                        "step",
                        "unit",
                        "valuePrefix",
                        "valueSuffix",
                        "precision"
                      ],
                      "additionalProperties": false
                    }
                  },
                  "result": {
                    "type": "object",
                    "properties": {
                      "id": {
                        "type": "string"
                      },
                      "label": {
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
                      "precision": {
                        "type": "integer",
                        "minimum": 0,
                        "maximum": 8
                      }
                    },
                    "required": [
                      "id",
                      "label",
                      "unit",
                      "valuePrefix",
                      "valueSuffix",
                      "precision"
                    ],
                    "additionalProperties": false
                  },
                  "fixedInputs": {
                    "anyOf": [
                      {
                        "type": "array",
                        "items": {
                          "type": "object",
                          "properties": {
                            "key": {
                              "type": "string"
                            },
                            "value": {
                              "type": "string"
                            }
                          },
                          "required": [
                            "key",
                            "value"
                          ],
                          "additionalProperties": false
                        }
                      },
                      {
                        "type": "null"
                      }
                    ]
                  }
                },
                "required": [
                  "calculatorId",
                  "calculatorTitle",
                  "description",
                  "currencyCode",
                  "inputs",
                  "result",
                  "fixedInputs"
                ],
                "additionalProperties": false
              }
            },
            "required": [
              "id",
              "type",
              "title",
              "fallbackText",
              "calculator"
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
                    },
                    "copyText": {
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
                    "kind",
                    "targetId",
                    "prompt",
                    "isPrimary",
                    "copyText"
                  ],
                  "additionalProperties": false
                }
              },
              "fallbackText": {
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
              "calculation",
              "actions",
              "fallbackText"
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
                    "type": "number"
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
                    },
                    "copyText": {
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
                    "kind",
                    "targetId",
                    "prompt",
                    "isPrimary",
                    "copyText"
                  ],
                  "additionalProperties": false
                }
              },
              "fallbackText": {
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
              "plan",
              "actions",
              "fallbackText"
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
                    },
                    "copyText": {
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
                    "kind",
                    "targetId",
                    "prompt",
                    "isPrimary",
                    "copyText"
                  ],
                  "additionalProperties": false
                }
              },
              "fallbackText": {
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
              "schedule",
              "actions",
              "fallbackText"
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
              },
              "fallbackText": {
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
              "checklist",
              "fallbackText"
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
              },
              "fallbackText": {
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
              "document",
              "fallbackText"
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
              },
              "fallbackText": {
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
              "copy",
              "fallbackText"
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
              },
              "fallbackText": {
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
              "partial",
              "fallbackText"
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
              },
              "fallbackText": {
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
              "error",
              "fallbackText"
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
                  "code"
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
              "fallbackText": {
                "anyOf": [
                  {
                    "type": "string"
                  },
                  {
                    "type": "null"
                  }
                ]
              },
              "codeBlock": {
                "type": "object",
                "properties": {
                  "label": {
                    "type": "string"
                  },
                  "language": {
                    "type": "string"
                  },
                  "fileName": {
                    "anyOf": [
                      {
                        "type": "string"
                      },
                      {
                        "type": "null"
                      }
                    ]
                  },
                  "content": {
                    "type": "string"
                  }
                },
                "required": [
                  "label",
                  "language",
                  "fileName",
                  "content"
                ],
                "additionalProperties": false
              }
            },
            "required": [
              "id",
              "type",
              "title",
              "fallbackText",
              "codeBlock"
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
                  "citation"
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
              "fallbackText": {
                "anyOf": [
                  {
                    "type": "string"
                  },
                  {
                    "type": "null"
                  }
                ]
              },
              "citation": {
                "type": "object",
                "properties": {
                  "text": {
                    "type": "string"
                  },
                  "sources": {
                    "type": "array",
                    "items": {
                      "type": "object",
                      "properties": {
                        "id": {
                          "type": "string"
                        },
                        "title": {
                          "type": "string"
                        },
                        "url": {
                          "type": "string"
                        },
                        "domain": {
                          "type": "string"
                        }
                      },
                      "required": [
                        "id",
                        "title",
                        "url",
                        "domain"
                      ],
                      "additionalProperties": false
                    }
                  }
                },
                "required": [
                  "text",
                  "sources"
                ],
                "additionalProperties": false
              }
            },
            "required": [
              "id",
              "type",
              "title",
              "fallbackText",
              "citation"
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
                  "diagram"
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
              "fallbackText": {
                "anyOf": [
                  {
                    "type": "string"
                  },
                  {
                    "type": "null"
                  }
                ]
              },
              "diagram": {
                "type": "object",
                "properties": {
                  "label": {
                    "type": "string"
                  },
                  "highlight": {
                    "anyOf": [
                      {
                        "type": "string"
                      },
                      {
                        "type": "null"
                      }
                    ]
                  },
                  "isSample": {
                    "type": "boolean"
                  },
                  "nodes": {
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
                        "groupId": {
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
                          "type": "string",
                          "enum": [
                            "input",
                            "process",
                            "decision",
                            "tool",
                            "data",
                            "output",
                            "person",
                            "system",
                            "event",
                            "other"
                          ]
                        },
                        "status": {
                          "type": "string",
                          "enum": [
                            "idle",
                            "active",
                            "completed",
                            "warning",
                            "failed",
                            "unknown"
                          ]
                        },
                        "x": {
                          "anyOf": [
                            {
                              "type": "number",
                              "minimum": 0,
                              "maximum": 1000
                            },
                            {
                              "type": "null"
                            }
                          ]
                        },
                        "y": {
                          "anyOf": [
                            {
                              "type": "number",
                              "minimum": 0,
                              "maximum": 1000
                            },
                            {
                              "type": "null"
                            }
                          ]
                        },
                        "icon": {
                          "anyOf": [
                            {
                              "type": "string",
                              "enum": [
                                "user",
                                "message",
                                "file",
                                "calculator",
                                "database",
                                "cloud",
                                "device",
                                "code",
                                "chart",
                                "calendar",
                                "shield",
                                "output",
                                "other"
                              ]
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
                        "description",
                        "groupId",
                        "category",
                        "status",
                        "x",
                        "y",
                        "icon"
                      ],
                      "additionalProperties": false
                    }
                  },
                  "edges": {
                    "type": "array",
                    "items": {
                      "type": "object",
                      "properties": {
                        "from": {
                          "type": "string"
                        },
                        "to": {
                          "type": "string"
                        },
                        "label": {
                          "anyOf": [
                            {
                              "type": "string"
                            },
                            {
                              "type": "null"
                            }
                          ]
                        },
                        "directed": {
                          "type": "boolean"
                        },
                        "relation": {
                          "type": "string",
                          "enum": [
                            "flow",
                            "dependency",
                            "conditional",
                            "feedback",
                            "association",
                            "sequence"
                          ]
                        },
                        "status": {
                          "type": "string",
                          "enum": [
                            "idle",
                            "active",
                            "completed",
                            "warning",
                            "failed",
                            "unknown"
                          ]
                        }
                      },
                      "required": [
                        "from",
                        "to",
                        "label",
                        "directed",
                        "relation",
                        "status"
                      ],
                      "additionalProperties": false
                    }
                  },
                  "layout": {
                    "type": "object",
                    "properties": {
                      "direction": {
                        "type": "string",
                        "enum": [
                          "LR",
                          "TB",
                          "AUTO"
                        ]
                      },
                      "spacing": {
                        "type": "string",
                        "enum": [
                          "compact",
                          "comfortable",
                          "spacious"
                        ]
                      },
                      "allowPanZoom": {
                        "type": "boolean"
                      },
                      "showMiniMap": {
                        "type": "boolean"
                      }
                    },
                    "required": [
                      "direction",
                      "spacing",
                      "allowPanZoom",
                      "showMiniMap"
                    ],
                    "additionalProperties": false
                  },
                  "groups": {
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
                        "tone": {
                          "type": "string",
                          "enum": [
                            "neutral",
                            "positive",
                            "warning",
                            "critical"
                          ]
                        },
                        "nodeIds": {
                          "type": "array",
                          "items": {
                            "type": "string"
                          }
                        }
                      },
                      "required": [
                        "id",
                        "label",
                        "description",
                        "tone",
                        "nodeIds"
                      ],
                      "additionalProperties": false
                    }
                  }
                },
                "required": [
                  "label",
                  "highlight",
                  "isSample",
                  "nodes",
                  "edges",
                  "layout",
                  "groups"
                ],
                "additionalProperties": false
              }
            },
            "required": [
              "id",
              "type",
              "title",
              "fallbackText",
              "diagram"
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
                  "options"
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
              "fallbackText": {
                "anyOf": [
                  {
                    "type": "string"
                  },
                  {
                    "type": "null"
                  }
                ]
              },
              "options": {
                "type": "object",
                "properties": {
                  "question": {
                    "type": "string"
                  },
                  "select": {
                    "type": "string",
                    "enum": [
                      "single",
                      "multi",
                      "rank"
                    ]
                  },
                  "choices": {
                    "type": "array",
                    "items": {
                      "type": "string"
                    }
                  },
                  "submitLabel": {
                    "type": "string"
                  }
                },
                "required": [
                  "question",
                  "select",
                  "choices",
                  "submitLabel"
                ],
                "additionalProperties": false
              }
            },
            "required": [
              "id",
              "type",
              "title",
              "fallbackText",
              "options"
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
                  "draft"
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
              "fallbackText": {
                "anyOf": [
                  {
                    "type": "string"
                  },
                  {
                    "type": "null"
                  }
                ]
              },
              "draft": {
                "type": "object",
                "properties": {
                  "kind": {
                    "type": "string",
                    "enum": [
                      "email",
                      "text",
                      "message",
                      "social",
                      "other"
                    ]
                  },
                  "recipient": {
                    "anyOf": [
                      {
                        "type": "string"
                      },
                      {
                        "type": "null"
                      }
                    ]
                  },
                  "variants": {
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
                        "subject": {
                          "anyOf": [
                            {
                              "type": "string"
                            },
                            {
                              "type": "null"
                            }
                          ]
                        },
                        "body": {
                          "type": "string"
                        }
                      },
                      "required": [
                        "id",
                        "label",
                        "subject",
                        "body"
                      ],
                      "additionalProperties": false
                    }
                  }
                },
                "required": [
                  "kind",
                  "recipient",
                  "variants"
                ],
                "additionalProperties": false
              }
            },
            "required": [
              "id",
              "type",
              "title",
              "fallbackText",
              "draft"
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
                  "recipe"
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
              "fallbackText": {
                "anyOf": [
                  {
                    "type": "string"
                  },
                  {
                    "type": "null"
                  }
                ]
              },
              "recipe": {
                "type": "object",
                "properties": {
                  "title": {
                    "type": "string"
                  },
                  "baseServings": {
                    "type": "integer"
                  },
                  "ingredients": {
                    "type": "array",
                    "items": {
                      "type": "object",
                      "properties": {
                        "id": {
                          "type": "string"
                        },
                        "name": {
                          "type": "string"
                        },
                        "amount": {
                          "type": "number"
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
                        }
                      },
                      "required": [
                        "id",
                        "name",
                        "amount",
                        "unit"
                      ],
                      "additionalProperties": false
                    }
                  },
                  "steps": {
                    "type": "array",
                    "items": {
                      "type": "object",
                      "properties": {
                        "id": {
                          "type": "string"
                        },
                        "title": {
                          "type": "string"
                        },
                        "text": {
                          "type": "string"
                        },
                        "timerSeconds": {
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
                        "id",
                        "title",
                        "text",
                        "timerSeconds"
                      ],
                      "additionalProperties": false
                    }
                  },
                  "notes": {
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
                  "title",
                  "baseServings",
                  "ingredients",
                  "steps",
                  "notes"
                ],
                "additionalProperties": false
              }
            },
            "required": [
              "id",
              "type",
              "title",
              "fallbackText",
              "recipe"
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
                  "map"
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
              "fallbackText": {
                "anyOf": [
                  {
                    "type": "string"
                  },
                  {
                    "type": "null"
                  }
                ]
              },
              "map": {
                "type": "object",
                "properties": {
                  "mode": {
                    "type": "string",
                    "enum": [
                      "markers",
                      "itinerary"
                    ]
                  },
                  "title": {
                    "type": "string"
                  },
                  "travelMode": {
                    "anyOf": [
                      {
                        "type": "string"
                      },
                      {
                        "type": "null"
                      }
                    ]
                  },
                  "providerConnected": {
                    "type": "boolean"
                  },
                  "isSample": {
                    "type": "boolean"
                  },
                  "locations": {
                    "type": "array",
                    "items": {
                      "type": "object",
                      "properties": {
                        "id": {
                          "type": "string"
                        },
                        "name": {
                          "type": "string"
                        },
                        "lat": {
                          "type": "number"
                        },
                        "lng": {
                          "type": "number"
                        },
                        "distanceLabel": {
                          "anyOf": [
                            {
                              "type": "string"
                            },
                            {
                              "type": "null"
                            }
                          ]
                        },
                        "note": {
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
                        "name",
                        "lat",
                        "lng",
                        "distanceLabel",
                        "note"
                      ],
                      "additionalProperties": false
                    }
                  },
                  "days": {
                    "type": "array",
                    "items": {
                      "type": "object",
                      "properties": {
                        "id": {
                          "type": "string"
                        },
                        "title": {
                          "type": "string"
                        },
                        "locations": {
                          "type": "array",
                          "items": {
                            "type": "object",
                            "properties": {
                              "id": {
                                "type": "string"
                              },
                              "name": {
                                "type": "string"
                              },
                              "lat": {
                                "type": "number"
                              },
                              "lng": {
                                "type": "number"
                              },
                              "distanceLabel": {
                                "anyOf": [
                                  {
                                    "type": "string"
                                  },
                                  {
                                    "type": "null"
                                  }
                                ]
                              },
                              "note": {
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
                              "name",
                              "lat",
                              "lng",
                              "distanceLabel",
                              "note"
                            ],
                            "additionalProperties": false
                          }
                        }
                      },
                      "required": [
                        "id",
                        "title",
                        "locations"
                      ],
                      "additionalProperties": false
                    }
                  }
                },
                "required": [
                  "mode",
                  "title",
                  "travelMode",
                  "providerConnected",
                  "isSample",
                  "locations",
                  "days"
                ],
                "additionalProperties": false
              }
            },
            "required": [
              "id",
              "type",
              "title",
              "fallbackText",
              "map"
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
                  "images"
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
              "fallbackText": {
                "anyOf": [
                  {
                    "type": "string"
                  },
                  {
                    "type": "null"
                  }
                ]
              },
              "imageGallery": {
                "type": "object",
                "properties": {
                  "query": {
                    "type": "string"
                  },
                  "isSample": {
                    "type": "boolean"
                  },
                  "images": {
                    "type": "array",
                    "items": {
                      "type": "object",
                      "properties": {
                        "id": {
                          "type": "string"
                        },
                        "url": {
                          "type": "string"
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
                        "url",
                        "caption"
                      ],
                      "additionalProperties": false
                    }
                  }
                },
                "required": [
                  "query",
                  "isSample",
                  "images"
                ],
                "additionalProperties": false
              }
            },
            "required": [
              "id",
              "type",
              "title",
              "fallbackText",
              "imageGallery"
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
                  "svg_illustration"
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
              "fallbackText": {
                "anyOf": [
                  {
                    "type": "string"
                  },
                  {
                    "type": "null"
                  }
                ]
              },
              "illustration": {
                "type": "object",
                "properties": {
                  "svg": {
                    "type": "string"
                  },
                  "altText": {
                    "type": "string"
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
                  },
                  "aspectRatio": {
                    "type": "number"
                  }
                },
                "required": [
                  "svg",
                  "altText",
                  "caption",
                  "aspectRatio"
                ],
                "additionalProperties": false
              }
            },
            "required": [
              "id",
              "type",
              "title",
              "fallbackText",
              "illustration"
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
                  "html_card"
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
              "fallbackText": {
                "anyOf": [
                  {
                    "type": "string"
                  },
                  {
                    "type": "null"
                  }
                ]
              },
              "htmlCard": {
                "type": "object",
                "properties": {
                  "html": {
                    "type": "string"
                  },
                  "css": {
                    "anyOf": [
                      {
                        "type": "string"
                      },
                      {
                        "type": "null"
                      }
                    ]
                  },
                  "altText": {
                    "type": "string"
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
                  },
                  "heightDp": {
                    "type": "integer"
                  }
                },
                "required": [
                  "html",
                  "css",
                  "altText",
                  "caption",
                  "heightDp"
                ],
                "additionalProperties": false
              }
            },
            "required": [
              "id",
              "type",
              "title",
              "fallbackText",
              "htmlCard"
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
                  "media_list"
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
              "fallbackText": {
                "anyOf": [
                  {
                    "type": "string"
                  },
                  {
                    "type": "null"
                  }
                ]
              },
              "mediaList": {
                "type": "object",
                "properties": {
                  "layout": {
                    "type": "string",
                    "enum": [
                      "thumbnails",
                      "feature"
                    ]
                  },
                  "items": {
                    "type": "array",
                    "items": {
                      "type": "object",
                      "properties": {
                        "id": {
                          "type": "string"
                        },
                        "title": {
                          "type": "string"
                        },
                        "text": {
                          "type": "string"
                        },
                        "imageUrl": {
                          "anyOf": [
                            {
                              "type": "string"
                            },
                            {
                              "type": "null"
                            }
                          ]
                        },
                        "imageAlt": {
                          "type": "string"
                        },
                        "sourceUrl": {
                          "anyOf": [
                            {
                              "type": "string"
                            },
                            {
                              "type": "null"
                            }
                          ]
                        },
                        "sourceLabel": {
                          "anyOf": [
                            {
                              "type": "string"
                            },
                            {
                              "type": "null"
                            }
                          ]
                        },
                        "badge": {
                          "anyOf": [
                            {
                              "type": "string"
                            },
                            {
                              "type": "null"
                            }
                          ]
                        },
                        "size": {
                          "type": "string",
                          "enum": [
                            "small",
                            "medium",
                            "large"
                          ]
                        }
                      },
                      "required": [
                        "id",
                        "title",
                        "text",
                        "imageUrl",
                        "imageAlt",
                        "sourceUrl",
                        "sourceLabel",
                        "badge",
                        "size"
                      ],
                      "additionalProperties": false
                    }
                  }
                },
                "required": [
                  "layout",
                  "items"
                ],
                "additionalProperties": false
              }
            },
            "required": [
              "id",
              "type",
              "title",
              "fallbackText",
              "mediaList"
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
                  "sports"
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
              "fallbackText": {
                "anyOf": [
                  {
                    "type": "string"
                  },
                  {
                    "type": "null"
                  }
                ]
              },
              "sports": {
                "type": "object",
                "properties": {
                  "league": {
                    "type": "string"
                  },
                  "asOf": {
                    "type": "string"
                  },
                  "source": {
                    "type": "string"
                  },
                  "providerConnected": {
                    "type": "boolean"
                  },
                  "isSample": {
                    "type": "boolean"
                  },
                  "games": {
                    "type": "array",
                    "items": {
                      "type": "object",
                      "properties": {
                        "id": {
                          "type": "string"
                        },
                        "home": {
                          "type": "string"
                        },
                        "away": {
                          "type": "string"
                        },
                        "scoreHome": {
                          "type": "number"
                        },
                        "scoreAway": {
                          "type": "number"
                        },
                        "status": {
                          "type": "string"
                        }
                      },
                      "required": [
                        "id",
                        "home",
                        "away",
                        "scoreHome",
                        "scoreAway",
                        "status"
                      ],
                      "additionalProperties": false
                    }
                  },
                  "standings": {
                    "type": "array",
                    "items": {
                      "type": "object",
                      "properties": {
                        "team": {
                          "type": "string"
                        },
                        "record": {
                          "type": "string"
                        },
                        "rank": {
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
                        "team",
                        "record",
                        "rank"
                      ],
                      "additionalProperties": false
                    }
                  }
                },
                "required": [
                  "league",
                  "asOf",
                  "source",
                  "providerConnected",
                  "isSample",
                  "games",
                  "standings"
                ],
                "additionalProperties": false
              }
            },
            "required": [
              "id",
              "type",
              "title",
              "fallbackText",
              "sports"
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
                  "election"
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
              "fallbackText": {
                "anyOf": [
                  {
                    "type": "string"
                  },
                  {
                    "type": "null"
                  }
                ]
              },
              "election": {
                "type": "object",
                "properties": {
                  "race": {
                    "type": "string"
                  },
                  "asOf": {
                    "type": "string"
                  },
                  "source": {
                    "type": "string"
                  },
                  "providerConnected": {
                    "type": "boolean"
                  },
                  "isSample": {
                    "type": "boolean"
                  },
                  "rows": {
                    "type": "array",
                    "items": {
                      "type": "object",
                      "properties": {
                        "label": {
                          "type": "string"
                        },
                        "value": {
                          "type": "number"
                        },
                        "displayValue": {
                          "anyOf": [
                            {
                              "type": "string"
                            },
                            {
                              "type": "null"
                            }
                          ]
                        },
                        "isLeading": {
                          "type": "boolean"
                        }
                      },
                      "required": [
                        "label",
                        "value",
                        "displayValue",
                        "isLeading"
                      ],
                      "additionalProperties": false
                    }
                  }
                },
                "required": [
                  "race",
                  "asOf",
                  "source",
                  "providerConnected",
                  "isSample",
                  "rows"
                ],
                "additionalProperties": false
              }
            },
            "required": [
              "id",
              "type",
              "title",
              "fallbackText",
              "election"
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
                  "connector"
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
              "fallbackText": {
                "anyOf": [
                  {
                    "type": "string"
                  },
                  {
                    "type": "null"
                  }
                ]
              },
              "connector": {
                "type": "object",
                "properties": {
                  "title": {
                    "type": "string"
                  },
                  "options": {
                    "type": "array",
                    "items": {
                      "type": "object",
                      "properties": {
                        "id": {
                          "type": "string"
                        },
                        "name": {
                          "type": "string"
                        },
                        "reason": {
                          "type": "string"
                        },
                        "actionLabel": {
                          "anyOf": [
                            {
                              "type": "string"
                            },
                            {
                              "type": "null"
                            }
                          ]
                        },
                        "isSupportedInApp": {
                          "type": "boolean"
                        },
                        "isConnected": {
                          "type": "boolean"
                        }
                      },
                      "required": [
                        "id",
                        "name",
                        "reason",
                        "actionLabel",
                        "isSupportedInApp",
                        "isConnected"
                      ],
                      "additionalProperties": false
                    }
                  }
                },
                "required": [
                  "title",
                  "options"
                ],
                "additionalProperties": false
              }
            },
            "required": [
              "id",
              "type",
              "title",
              "fallbackText",
              "connector"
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
                  "website_preview"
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
              "fallbackText": {
                "anyOf": [
                  {
                    "type": "string"
                  },
                  {
                    "type": "null"
                  }
                ]
              },
              "website": {
                "type": "object",
                "properties": {
                  "title": {
                    "type": "string"
                  },
                  "description": {
                    "type": "string"
                  },
                  "entryFile": {
                    "type": "string"
                  },
                  "files": {
                    "type": "array",
                    "items": {
                      "type": "object",
                      "properties": {
                        "path": {
                          "type": "string"
                        },
                        "contentType": {
                          "type": "string"
                        },
                        "content": {
                          "type": "string"
                        }
                      },
                      "required": [
                        "path",
                        "contentType",
                        "content"
                      ],
                      "additionalProperties": false
                    }
                  },
                  "artifactId": {
                    "anyOf": [
                      {
                        "type": "string"
                      },
                      {
                        "type": "null"
                      }
                    ]
                  },
                  "fileCount": {
                    "type": "integer"
                  },
                  "previewUrl": {
                    "anyOf": [
                      {
                        "type": "string"
                      },
                      {
                        "type": "null"
                      }
                    ]
                  },
                  "downloadUrl": {
                    "anyOf": [
                      {
                        "type": "string"
                      },
                      {
                        "type": "null"
                      }
                    ]
                  },
                  "downloadExpiresInSeconds": {
                    "type": "integer"
                  }
                },
                "required": [
                  "title",
                  "description",
                  "entryFile",
                  "files",
                  "artifactId",
                  "fileCount",
                  "previewUrl",
                  "downloadUrl",
                  "downloadExpiresInSeconds"
                ],
                "additionalProperties": false
              }
            },
            "required": [
              "id",
              "type",
              "title",
              "fallbackText",
              "website"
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
                  "file_artifact"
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
              "fallbackText": {
                "anyOf": [
                  {
                    "type": "string"
                  },
                  {
                    "type": "null"
                  }
                ]
              },
              "file": {
                "type": "object",
                "properties": {
                  "title": {
                    "type": "string"
                  },
                  "description": {
                    "type": "string"
                  },
                  "fileName": {
                    "type": "string"
                  },
                  "contentType": {
                    "type": "string"
                  },
                  "content": {
                    "type": "string"
                  },
                  "artifactId": {
                    "anyOf": [
                      {
                        "type": "string"
                      },
                      {
                        "type": "null"
                      }
                    ]
                  },
                  "downloadUrl": {
                    "anyOf": [
                      {
                        "type": "string"
                      },
                      {
                        "type": "null"
                      }
                    ]
                  },
                  "byteSize": {
                    "type": "integer"
                  },
                  "downloadExpiresInSeconds": {
                    "type": "integer"
                  }
                },
                "required": [
                  "title",
                  "description",
                  "fileName",
                  "contentType",
                  "content",
                  "artifactId",
                  "downloadUrl",
                  "byteSize",
                  "downloadExpiresInSeconds"
                ],
                "additionalProperties": false
              }
            },
            "required": [
              "id",
              "type",
              "title",
              "fallbackText",
              "file"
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
                  "website"
                ]
              },
              "title": {
                "type": "string"
              },
              "fallbackText": {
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
                "type": "string"
              },
              "html": {
                "type": "string"
              },
              "entryFile": {
                "type": "string"
              },
              "files": {
                "type": "array",
                "items": {
                  "type": "object",
                  "properties": {
                    "path": {
                      "type": "string"
                    },
                    "mime": {
                      "type": "string"
                    },
                    "content": {
                      "type": "string"
                    }
                  },
                  "required": [
                    "path",
                    "mime",
                    "content"
                  ],
                  "additionalProperties": false
                }
              },
              "devices": {
                "type": "array",
                "items": {
                  "type": "string",
                  "enum": [
                    "phone",
                    "tablet",
                    "desktop"
                  ]
                }
              },
              "height": {
                "anyOf": [
                  {
                    "type": "integer"
                  },
                  {
                    "type": "null"
                  }
                ]
              },
              "artifactId": {
                "anyOf": [
                  {
                    "type": "string"
                  },
                  {
                    "type": "null"
                  }
                ]
              },
              "previewUrl": {
                "anyOf": [
                  {
                    "type": "string"
                  },
                  {
                    "type": "null"
                  }
                ]
              },
              "downloadUrl": {
                "anyOf": [
                  {
                    "type": "string"
                  },
                  {
                    "type": "null"
                  }
                ]
              },
              "fileCount": {
                "type": "integer"
              },
              "byteSize": {
                "type": "integer"
              },
              "downloadExpiresInSeconds": {
                "type": "integer"
              }
            },
            "required": [
              "id",
              "type",
              "title",
              "fallbackText",
              "description",
              "html",
              "entryFile",
              "files",
              "devices",
              "height",
              "artifactId",
              "previewUrl",
              "downloadUrl",
              "fileCount",
              "byteSize",
              "downloadExpiresInSeconds"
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
                  "download"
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
              "fallbackText": {
                "anyOf": [
                  {
                    "type": "string"
                  },
                  {
                    "type": "null"
                  }
                ]
              },
              "name": {
                "type": "string"
              },
              "format": {
                "type": "string",
                "enum": ["pdf","md","txt","csv","json","html","docx","xlsx","pptx"]
              },
              "sourceFormat": {
                "type": "string",
                "enum": ["markdown","plain","csv","json","html","sheets_json","slides_json","files"]
              },
              "mime": {
                "type": "string"
              },
              "size": {
                "type": "string"
              },
              "content": {
                "type": "string"
              },
              "url": {
                "anyOf": [
                  {
                    "type": "string"
                  },
                  {
                    "type": "null"
                  }
                ]
              },
              "artifactId": {
                "anyOf": [
                  {
                    "type": "string"
                  },
                  {
                    "type": "null"
                  }
                ]
              },
              "downloadUrl": {
                "anyOf": [
                  {
                    "type": "string"
                  },
                  {
                    "type": "null"
                  }
                ]
              },
              "byteSize": {
                "type": "integer"
              },
              "downloadExpiresInSeconds": {
                "type": "integer"
              },
              "encoding": {
                "type": "string",
                "enum": [
                  "utf8",
                  "base64"
                ]
              }
            },
            "required": [
              "id",
              "type",
              "title",
              "fallbackText",
              "name",
              "format",
              "sourceFormat",
              "mime",
              "size",
              "content",
              "url",
              "artifactId",
              "downloadUrl",
              "byteSize",
              "downloadExpiresInSeconds",
              "encoding"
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
                  "bundle"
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
              "fallbackText": {
                "anyOf": [
                  {
                    "type": "string"
                  },
                  {
                    "type": "null"
                  }
                ]
              },
              "name": {
                "type": "string"
              },
              "entry": {
                "type": "string"
              },
              "files": {
                "type": "array",
                "items": {
                  "type": "object",
                  "properties": {
                    "path": {
                      "type": "string"
                    },
                    "mime": {
                      "type": "string"
                    },
                    "size": {
                      "type": "string"
                    },
                    "content": {
                      "type": "string"
                    }
                  },
                  "required": [
                    "path",
                    "mime",
                    "size",
                    "content"
                  ],
                  "additionalProperties": false
                }
              },
              "artifactId": {
                "anyOf": [
                  {
                    "type": "string"
                  },
                  {
                    "type": "null"
                  }
                ]
              },
              "previewUrl": {
                "anyOf": [
                  {
                    "type": "string"
                  },
                  {
                    "type": "null"
                  }
                ]
              },
              "downloadUrl": {
                "anyOf": [
                  {
                    "type": "string"
                  },
                  {
                    "type": "null"
                  }
                ]
              },
              "fileCount": {
                "type": "integer"
              },
              "byteSize": {
                "type": "integer"
              },
              "downloadExpiresInSeconds": {
                "type": "integer"
              }
            },
            "required": [
              "id",
              "type",
              "title",
              "fallbackText",
              "name",
              "entry",
              "files",
              "artifactId",
              "previewUrl",
              "downloadUrl",
              "fileCount",
              "byteSize",
              "downloadExpiresInSeconds"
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
                  "action_buttons"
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
              "fallbackText": {
                "anyOf": [
                  {
                    "type": "string"
                  },
                  {
                    "type": "null"
                  }
                ]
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
                    },
                    "copyText": {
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
                    "kind",
                    "targetId",
                    "prompt",
                    "isPrimary",
                    "copyText"
                  ],
                  "additionalProperties": false
                }
              }
            },
            "required": [
              "id",
              "type",
              "title",
              "fallbackText",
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
                  "document_reference"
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
              "fallbackText": {
                "anyOf": [
                  {
                    "type": "string"
                  },
                  {
                    "type": "null"
                  }
                ]
              },
              "documentReference": {
                "type": "object",
                "properties": {
                  "resourceType": {
                    "type": "string",
                    "enum": [
                      "upload",
                      "artifact"
                    ]
                  },
                  "artifactId": {
                    "anyOf": [
                      {
                        "type": "string"
                      },
                      {
                        "type": "null"
                      }
                    ]
                  },
                  "uploadId": {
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
                    "anyOf": [
                      {
                        "type": "string"
                      },
                      {
                        "type": "null"
                      }
                    ]
                  },
                  "fileName": {
                    "anyOf": [
                      {
                        "type": "string"
                      },
                      {
                        "type": "null"
                      }
                    ]
                  },
                  "mimeType": {
                    "anyOf": [
                      {
                        "type": "string"
                      },
                      {
                        "type": "null"
                      }
                    ]
                  },
                  "sizeBytes": {
                    "anyOf": [
                      {
                        "type": "integer"
                      },
                      {
                        "type": "null"
                      }
                    ]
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
                  "subtitle": {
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
                  "excerpt": {
                    "anyOf": [
                      {
                        "type": "string"
                      },
                      {
                        "type": "null"
                      }
                    ]
                  },
                  "section": {
                    "anyOf": [
                      {
                        "type": "string"
                      },
                      {
                        "type": "null"
                      }
                    ]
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
                  },
                  "createdAt": {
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
                  "resourceType",
                  "artifactId",
                  "uploadId",
                  "title",
                  "fileName",
                  "mimeType",
                  "sizeBytes",
                  "pageCount",
                  "subtitle",
                  "description",
                  "excerpt",
                  "section",
                  "page",
                  "createdAt"
                ],
                "additionalProperties": false
              }
            },
            "required": [
              "id",
              "type",
              "title",
              "fallbackText",
              "documentReference"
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
          },
          "iconType": {
            "anyOf": [
              {
                "type": "string",
                "enum": [
                  "sparkle",
                  "calendar",
                  "document",
                  "trend",
                  "target",
                  "calculator",
                  "plan",
                  "chart",
                  "check",
                  "copy",
                  "file",
                  "refresh",
                  "alert"
                ]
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
          "prompt",
          "iconType"
        ],
        "additionalProperties": false
      }
    },
    "continuationChips": {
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
          },
          "iconType": {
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
          "prompt",
          "iconType"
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
    "version",
    "schemaVersion",
    "mode",
    "title",
    "summaryText",
    "blocks",
    "continuationSuggestions",
    "continuationChips",
    "isPartial",
    "partialReason"
  ],
  "additionalProperties": false
} as const;
