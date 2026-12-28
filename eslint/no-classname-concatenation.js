const classPropertyPattern = /^(?:class|className|.+ClassName)$/u;
const classHelpers = new Set(["clsx", "cn", "cx", "twJoin", "twMerge"]);
const functionTypes = new Set([
  "ArrowFunctionExpression",
  "FunctionDeclaration",
  "FunctionExpression",
]);

/** Returns the name of a property key that is an identifier, a string or a number. */
function staticPropertyName(node) {
  if (node.type === "Identifier") return node.name;
  if (
    node.type === "Literal" &&
    (typeof node.value === "string" || typeof node.value === "number")
  ) {
    return String(node.value);
  }
  return undefined;
}

function isClassProperty(node) {
  const name = staticPropertyName(node);
  return name !== undefined && classPropertyPattern.test(name);
}

function isClassHelperCall({ callee }) {
  return callee.type === "Identifier" && classHelpers.has(callee.name);
}

function isNode(value) {
  return Boolean(value) && typeof value === "object" && "type" in value;
}

/**
 * Tailwind finds classes by scanning source text for complete tokens, so a class assembled at
 * runtime silently has no CSS. The rule follows class values through local variables, functions,
 * object maps, class helpers and `tailwind-variants` options. It cannot follow imports.
 *
 * @type {import("eslint").Rule.RuleModule}
 */
export const noClassNameConcatenation = {
  create(context) {
    const { sourceCode } = context;

    /** Finds the values a local identifier can hold where it is used. */
    function localValues(identifier) {
      for (let scope = sourceCode.getScope(identifier); scope; scope = scope.upper) {
        const variable = scope.set.get(identifier.name);
        if (!variable) continue;

        const values = [];
        for (const { node, type } of variable.defs) {
          if (type === "Variable" && node.init) values.push(node.init);
          else if (type === "FunctionName" && functionTypes.has(node.type)) values.push(node);
        }
        for (const { identifier: target, writeExpr } of variable.references) {
          if (writeExpr && target.range[0] <= identifier.range[0]) values.push(writeExpr);
        }
        return values;
      }
      return [];
    }

    /** Wraps a check to visit each node once, after resolving identifiers and type wrappers. */
    function createResolvedCheck(check) {
      const seen = new WeakSet();

      return function visit(node) {
        if (seen.has(node)) return;
        seen.add(node);

        switch (node.type) {
          case "Identifier":
            localValues(node).forEach(visit);
            break;
          case "ChainExpression":
          case "TSAsExpression":
          case "TSInstantiationExpression":
          case "TSNonNullExpression":
          case "TSSatisfiesExpression":
          case "TSTypeAssertion":
            visit(node.expression);
            break;
          default:
            check(node);
        }
      };
    }

    /** Checks every property of an object, including the properties of spread local objects. */
    function createObjectCheck(checkProperty, checkNonObject) {
      const checkObject = createResolvedCheck((node) => {
        if (node.type !== "ObjectExpression") {
          checkNonObject?.(node);
          return;
        }
        for (const property of node.properties) {
          if (property.type === "SpreadElement") checkObject(property.argument);
          else if (property.kind === "init") checkProperty(property);
        }
      });
      return checkObject;
    }

    /** Checks the returned values of a function, but not those of functions nested in it. */
    function checkFunctionReturns(node) {
      if (node.type === "ArrowFunctionExpression" && node.expression) {
        checkClassValue(node.body);
        return;
      }

      function visit(current) {
        if (functionTypes.has(current.type)) return;
        if (current.type === "ReturnStatement") {
          if (current.argument) checkClassValue(current.argument);
          return;
        }
        for (const key of sourceCode.visitorKeys[current.type] ?? []) {
          [current[key]].flat().filter(isNode).forEach(visit);
        }
      }
      visit(node.body);
    }

    /** Checks `classes.active` and `classes[state]` without checking unrelated members. */
    function checkClassMember({ computed, object, property }) {
      const name =
        computed && property.type !== "Literal" ? undefined : staticPropertyName(property);

      const checkObject = createResolvedCheck((value) => {
        if (value.type === "ArrayExpression") {
          const elements = name === undefined ? value.elements : [value.elements[Number(name)]];
          elements.filter(Boolean).forEach(checkClassValue);
        } else if (value.type === "ObjectExpression") {
          for (const member of value.properties) {
            if (member.type === "SpreadElement") {
              checkObject(member.argument);
            } else if (
              member.kind === "init" &&
              (name === undefined || staticPropertyName(member.key) === name)
            ) {
              checkClassValue(member.value);
            }
          }
        }
      });
      checkObject(object);
    }

    const checkClassValue = createResolvedCheck((node) => {
      switch (node.type) {
        case "TemplateLiteral":
          if (node.expressions.length > 0) context.report({ messageId: "noInterpolation", node });
          break;
        case "BinaryExpression":
          if (node.operator === "+") context.report({ messageId: "noConcatenation", node });
          break;
        case "ConditionalExpression":
          checkClassValue(node.consequent);
          checkClassValue(node.alternate);
          break;
        case "LogicalExpression":
          if (node.operator !== "&&") checkClassValue(node.left);
          checkClassValue(node.right);
          break;
        case "AssignmentExpression":
          checkClassValue(node.right);
          break;
        case "SequenceExpression":
          checkClassValue(node.expressions.at(-1));
          break;
        case "AwaitExpression":
        case "YieldExpression":
          if (node.argument) checkClassValue(node.argument);
          break;
        case "ArrayExpression":
          node.elements.filter(Boolean).forEach(checkClassValue);
          break;
        case "MemberExpression":
          checkClassMember(node);
          break;
        case "ArrowFunctionExpression":
        case "FunctionDeclaration":
        case "FunctionExpression":
          checkFunctionReturns(node);
          break;
        case "CallExpression": {
          const { callee } = node;
          if (callee.type === "MemberExpression") {
            if (!callee.computed && callee.property.name === "join") checkClassMap(callee.object);
          } else if (!isClassHelperCall(node)) {
            // The CallExpression visitor checks the arguments of class helpers.
            checkClassValue(callee);
          }
          break;
        }
        default:
      }
    });

    /** Checks a class helper argument. Object keys are classes there, and values are conditions. */
    const checkHelperInput = createResolvedCheck((node) => {
      switch (node.type) {
        case "SpreadElement":
          checkHelperInput(node.argument);
          break;
        case "ArrayExpression":
          node.elements.filter(Boolean).forEach(checkHelperInput);
          break;
        case "ConditionalExpression":
          checkHelperInput(node.consequent);
          checkHelperInput(node.alternate);
          break;
        case "LogicalExpression":
          if (node.operator !== "&&") checkHelperInput(node.left);
          checkHelperInput(node.right);
          break;
        case "ObjectExpression":
          for (const property of node.properties) {
            if (property.type === "SpreadElement") checkHelperInput(property.argument);
            else if (property.computed) checkClassValue(property.key);
          }
          break;
        default:
          checkClassValue(node);
      }
    });

    // tv({ base, slots: { slot }, variants: { group: { value: classes | { slot } } } }).
    // The Property visitor checks `class` and `className` in compound variants and slots.
    const checkClassMap = createObjectCheck(({ value }) => checkClassValue(value), checkClassValue);
    const checkVariantValues = createObjectCheck(
      ({ value }) => checkClassMap(value),
      checkClassValue,
    );
    const checkVariantGroups = createObjectCheck(({ value }) => checkVariantValues(value));
    const checkTvOptions = createObjectCheck(({ key, value }) => {
      const name = staticPropertyName(key);
      if (name === "base") checkClassValue(value);
      else if (name === "slots") checkClassMap(value);
      else if (name === "variants") checkVariantGroups(value);
    });

    return {
      CallExpression(node) {
        if (isClassHelperCall(node)) {
          node.arguments.forEach(checkHelperInput);
        } else if (node.callee.type === "Identifier" && node.callee.name === "tv") {
          if (node.arguments[0]) checkTvOptions(node.arguments[0]);
        }
      },
      JSXAttribute({ name, value }) {
        if (
          name.type === "JSXIdentifier" &&
          classPropertyPattern.test(name.name) &&
          value?.type === "JSXExpressionContainer" &&
          value.expression.type !== "JSXEmptyExpression"
        ) {
          checkClassValue(value.expression);
        }
      },
      Property({ key, kind, value }) {
        if (kind === "init" && isClassProperty(key)) checkClassValue(value);
      },
      PropertyDefinition({ key, value }) {
        if (value && isClassProperty(key)) checkClassValue(value);
      },
    };
  },
  meta: {
    docs: { description: "Require complete static tokens in React class expressions" },
    schema: [],
    type: "problem",
    messages: {
      noConcatenation:
        "Do not build CSS classes with + concatenation; select complete class tokens instead.",
      noInterpolation:
        "Do not interpolate CSS classes in a template literal; select complete class tokens instead.",
    },
  },
};
